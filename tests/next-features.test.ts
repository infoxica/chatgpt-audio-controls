import { expect, test } from 'bun:test';
import { ResponseLifecycle } from '../src/content/response-lifecycle';
import { estimatedSentence } from '../src/content/estimated-highlight';
import { defaultLayout, migrateLayout, isLayout } from '../src/shared/layout';
import { dockGeometry, fits } from '../src/content/layout-geometry';
import copy from '../src/shared/i18n/next.json';
import { LOCALES } from '../src/shared/i18n/core';
import { nextEnglish, nextCopy } from '../src/shared/i18n/next';
import { rangeFill } from '../src/shared/range-fill';
import { getStoredSettings } from '../src/shared/storage';

test('range fill follows the usable media interval and clamps unknown or outlying values', () => {
  expect(rangeFill(95, 10, 110)).toBe('85%');
  expect(rangeFill(-1, 0, 1)).toBe('0%');
  expect(rangeFill(5, 0, 1)).toBe('100%');
  expect(rangeFill(1, 1, 1)).toBe('0%');
  expect(rangeFill(NaN, 0, 1)).toBe('0%');
});

test('automation preferences require explicit booleans and do not enable from malformed storage', () => {
  expect(getStoredSettings({}).firstPlayReply).toBe('latest');
  expect(getStoredSettings({'cgpt-ra-settings.firstPlayReply':'in-view'}).firstPlayReply).toBe('in-view');
  expect(getStoredSettings({'cgpt-ra-settings.firstPlayReply':'invalid'}).firstPlayReply).toBe('latest');
  expect(getStoredSettings({}).autoReadResponses).toBe(false);
  expect(getStoredSettings({'cgpt-ra-settings':{autoReadResponses:'true',estimatedHighlight:'false'}})).not.toHaveProperty('estimatedHighlight');
  expect(getStoredSettings({'cgpt-ra-settings.autoReadResponses':true}).autoReadResponses).toBe(true);
  expect(getStoredSettings({'cgpt-ra-settings.autoReadResponses':'true'}).autoReadResponses).toBe(false);
});

test('1.5 copy covers all 67 locales with English fallback', () => {
  expect(Object.keys(copy).sort()).toEqual(Object.keys(LOCALES).sort());
  for (const values of Object.values(copy)) {
    expect(Object.keys(values).sort()).toEqual(Object.keys(nextEnglish).sort());
    for (const text of Object.values(values)) expect(text.trim().length).toBeGreaterThan(0);
  }
  expect(nextCopy('invalid')).toEqual(nextEnglish);
});

test('autoplay consumes interrupted and busy completions without queuing, and pause cancels collapse', () => {
  let reads = 0, collapsed = 0;
  const c = new ResponseLifecycle(() => {}, () => collapsed++);
  const row = (id: string, streaming = false) => ({id, streaming, element: {dataset:{messageId:"test"}} as HTMLElement, read: {click: () => reads++} as any});
  c.scan('/c/a',true,true,false,[]);
  c.scan('/c/a',true,true,false,[row('aborted',true)]); c.interrupted();
  c.scan('/c/a',true,true,false,[row('aborted')]); expect(reads).toBe(0);
  c.submitted(); c.scan('/c/a',true,true,true,[row('busy')]);
  c.scan('/c/a',true,true,false,[row('busy')]); expect(reads).toBe(0);
  c.submitted(); c.scan('/c/a',true,true,false,[row('auto')]); expect(reads).toBe(1);
  const a={session:1,position:0,duration:10,rate:1,advancing:true,now:0};
  c.activity({...a,event:'start'}); c.activity({...a,event:'progress',position:9});
  c.activity({...a,event:'pause'}); c.activity({...a,event:'ended',position:10}); expect(collapsed).toBe(0);
  c.scan('/c/a',false,true,false,[row('auto')]); c.submitted(); c.scan('/c/a',false,true,false,[row('disabled')]); expect(reads).toBe(1);
});

test('autoplay keeps the assistant ID even when audio starts between unmount and remount', () => {
  const c = new ResponseLifecycle(() => {}, () => {});
  const row = () => ({
    id:'turn-target', streaming:false,
    element:{isConnected:true, dataset:{messageId:'message-target'}} as HTMLElement,
    read:{click() {}, disabled:false} as HTMLButtonElement,
  });
  const original = row();
  c.scan('/c/chat',true,true,false,[]);
  c.submitted();
  c.scan('/c/chat',true,true,false,[original]);
  Object.assign(original.element, {isConnected:false});
  c.scan('/c/chat',true,true,false,[]);
  c.activity({session:1,event:'start',position:0,duration:10,rate:1,advancing:true,now:0});
  expect(c.messageId).toBe('message-target');
  const replacement = row();
  c.scan('/c/chat',true,true,true,[replacement]);
  expect(c.response).toBe(replacement.element);
  expect(c.isAutomatic(1)).toBe(true);
});
test('autoplay ignores history, background completions and duplicates; Stop cannot complete it', () => {
  let reads = 0, expanded = 0, collapsed = 0;
  const controller = new ResponseLifecycle(() => expanded++, () => collapsed++);
  const row = (id: string, streaming = false) => ({ id, streaming, element: { isConnected: true, dataset:{messageId:id} } as HTMLElement, read: { disabled: false, click: () => reads++ } as any });
  controller.scan('/c/one', true, true, false, [row('history')]); expect(reads).toBe(0);
  controller.scan('/c/one', true, true, false, [row('new', true)]);
  controller.scan('/c/one', true, false, false, [row('new')]);
  controller.scan('/c/one', true, true, false, [row('new')]); expect(reads).toBe(0);
  controller.submitted(); controller.scan('/c/one', true, true, false, [row('next')]);
  controller.scan('/c/one', true, true, false, [row('next')]); expect(reads).toBe(1);
  const activity = { session: 1, position: 0, duration: 10, rate: 1, advancing: true, now: 0 };
  controller.activity({ ...activity, event: 'start' }); expect(expanded).toBe(1);
  controller.activity({ ...activity, event: 'progress', position: 2 });
  controller.activity({ ...activity, event: 'stop' });
  controller.activity({ ...activity, event: 'ended', position: 10 }); expect(collapsed).toBe(0);
});
test('a submitted first reply survives URL assignment, toolbar delay and same-chat updates', () => {
  for (const [home, chat] of [['/', '/c/first'], ['/g/example/project','/g/example/c/first']]) {
    const c = new ResponseLifecycle(() => {}, () => {}), reads: string[] = [];
    const row = (id: string, streaming = false) => ({id, streaming, element: {dataset:{messageId:"test"}} as HTMLElement, read: {click: () => reads.push(id)} as any});
    c.scan(home,true,true,false,[]);
    c.submitted();
    c.scan(chat,true,true,false,[row('earlier'),row('first',true)],1);
    c.scan(chat,true,true,false,[row('earlier'),{...row('first'),read:null}],2);
    c.scan(chat,true,true,false,[row('earlier'),row('first')],100);
    expect(reads).toEqual(['first']);
    c.scan('/c/elsewhere',true,true,false,[row('existing')]);
    expect(reads).toEqual(['first']);
  }
});
test('autoplay collapses only after advancing natural completion and resets on navigation', () => {
  let collapsed = 0, reads = 0;
  const c = new ResponseLifecycle(() => {}, () => collapsed++);
  const row = { id: 'new', streaming: false, element: {dataset:{messageId:"test"}} as HTMLElement, read: { click: () => reads++ } as any };
  c.scan('/c/one', true, true, false, []); c.submitted(); c.scan('/c/one', true, true, false, [row]);
  const a = { session: 1, position: 0, duration: 10, rate: 1, advancing: true, now: 0 };
  c.activity({ ...a, event: 'start' }); c.activity({ ...a, event: 'ended', position: 1 }); expect(collapsed).toBe(0);
  c.activity({ ...a, event: 'progress', position: 9 }); c.activity({ ...a, event: 'ended', position: 10 }); expect(collapsed).toBe(1);
  c.scan('/c/two', true, true, false, [row]); expect(reads).toBe(1);
});
test('estimated highlighting uses media position and requires known duration', () => {
  expect(estimatedSentence('One. Two.', 1, 0, 'en')).toBeNull();
  expect(estimatedSentence('One. Two.', 1, Infinity, 'en')).toBeNull();
  expect(estimatedSentence('One. Two.', 1, 10, 'en')).toEqual({ start: 0, end: 5 });
  expect(estimatedSentence('One. Two.', 8, 10, 'en')).toEqual({ start: 5, end: 9 });
  expect(estimatedSentence('One. Two.', 2, 10, 'en')).toEqual({ start: 0, end: 5 });
});
test('v3 preserves v2 placements and validates free coordinates', () => {
  const old = { version: 2, desktop: { preset: 'split-bottom', seekFirst: false }, narrow: { preset: 'composer', seekFirst: true } };
  expect(migrateLayout(old)).toEqual({ ...old, version: 3 });
  const next = { ...defaultLayout(), desktop: { preset: 'free' as const, seekFirst: true, position: { x: .2, y: .4 } } };
  expect(isLayout(next)).toBe(true);
  for (const x of [NaN, Infinity, -1, 2, '0.2']) expect(isLayout({ ...next, desktop: { ...next.desktop, position: { x, y: .5 } } })).toBe(false);
  const viewport = { x: 10, y: 10, width: 1000, height: 700 };
  for (const x of [0, .3, 1]) for (const y of [0, .7, 1]) {
    const g = dockGeometry({ ...next.desktop, position: { x, y } }, viewport, true)!;
    for (const r of [g.seek, g.controls, g.circle]) expect(fits(r, viewport)).toBe(true);
  }
});
