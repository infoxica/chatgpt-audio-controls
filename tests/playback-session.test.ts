import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PlaybackSession } from '../src/content/playback-session';

class Media extends EventTarget {
  static instances: Media[] = [];
  src = ''; currentSrc = ''; currentTime = 0; duration = 3600;
  playbackRate = 1; defaultPlaybackRate = 1; volume = 1; muted = false;
  paused = true; ended = false; preload = ''; failPlay = false;
  constructor() { super(); Media.instances.push(this); }
  async play() { if (this.failPlay) throw Error('NotAllowedError'); this.paused = false; this.dispatchEvent(new Event('play')); }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  load() { if (this.src) queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata'))); }
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  advance(time: number) { this.currentTime += time; this.dispatchEvent(new Event('timeupdate')); }
}
const original = globalThis.Audio;
const sessions: PlaybackSession[] = [];
afterEach(() => { sessions.forEach(s => s.dispose()); sessions.length = 0; globalThis.Audio = original; Media.instances.length = 0; });
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
function setup(retain: (source: string, signal: AbortSignal) => Promise<Blob> = async () => new Blob(['audio']), Session = PlaybackSession) {
  globalThis.Audio = Media as unknown as typeof Audio;
  let failures = 0;
  const session = new Session(retain, () => {}, () => failures++);
  sessions.push(session);
  const host = new Media(); host.src = 'new-response.wav'; host.currentSrc = 'old-response.wav';
  host.currentTime = 42; host.playbackRate = 1.5; host.volume = .4; host.paused = false;
  host.addEventListener('pause', () => { host.src = ''; host.currentTime = 0; host.duration = 0; });
  session.attach(host as unknown as HTMLMediaElement);
  return { session, host, failures: () => failures };
}

test('destructive pause retains exact position, rate, volume and duration; resume needs progress', async () => {
  const sources: string[] = [];
  const { session, host } = setup(async source => { sources.push(source); return new Blob(['exact source']); });
  session.toggle();
  expect(host.src).toBe(''); expect(session.time).toBe(42); expect(session.duration).toBe(3600);
  await flush();
  const owned = session.media as unknown as Media;
  expect(owned.playbackRate).toBe(1.5); expect(owned.volume).toBe(.4);
  expect(sources).toEqual(['new-response.wav']);
  session.toggle(); expect(session.playing).toBe(false); expect(session.loading).toBe(true);
  owned.advance(1); expect(session.playing).toBe(true); expect(session.loading).toBe(false);
  for (let i = 0; i < 3; i++) { session.toggle(); expect(session.time).toBe(43 + i); session.toggle(); owned.advance(1); }
  expect(session.time).toBe(46); session.seek(2700); expect(session.time).toBe(2700);
  expect(await (await session.blob()).text()).toBe('exact source');
});

test('pause while retention is pending cancels playback intent without losing seek position', async () => {
  let resolve!: (blob: Blob) => void;
  const { session } = setup(() => new Promise(r => { resolve = r; }));
  session.toggle(); session.toggle(); expect(session.loading).toBe(true);
  session.toggle(); session.seek(60); resolve(new Blob(['audio'])); await flush();
  expect(session.paused).toBe(true); expect(session.media?.paused).toBe(true); expect(session.time).toBe(60);
  session.toggle(); (session.media as unknown as Media).advance(1); expect(session.playing).toBe(true);
});

test('Stop silences destructive native playback, resets to zero and retains exact bytes', async () => {
  let resolve!: (blob: Blob) => void;
  const { session, host } = setup(() => new Promise(r => { resolve = r; }));
  const identity = session.sessionId;
  session.stop(); session.stop();
  void host.play(); // a previously queued native completion must also stay silent
  expect(host.paused).toBe(true); expect(session.sessionId).toBe(identity);
  expect(host.paused).toBe(true); expect(session.paused).toBe(true); expect(session.time).toBe(0);
  const owned = session.media as unknown as Media;
  void owned.play(); // stale native/media play event cannot undo Stop
  expect(owned.paused).toBe(true);
  resolve(new Blob(['retained'])); await flush();
  expect(session.loading).toBe(false); expect(session.time).toBe(0); expect(owned.paused).toBe(true);
  expect(await (await session.blob()).text()).toBe('retained');
  session.toggle(); owned.advance(1);
  expect(session.playing).toBe(true); expect(session.time).toBe(1);
});

test('a late native play completion after cancelling a switch cannot resume a reused host', async () => {
  const { session, host } = setup();
  host.pause();
  session.pauseForSwitch();
  const retained = session.media;
  expect(retained).not.toBe(host as unknown as HTMLMediaElement);
  host.src = 'next.wav';
  const controller = new AbortController();
  let complete!: () => void;
  const pending = session.trySwitch(host as unknown as HTMLMediaElement, () =>
    new Promise<void>(resolve => { complete = () => { host.paused = false; resolve(); }; }), controller.signal);
  controller.abort();
  session.stop();
  complete();
  await expect(pending).rejects.toMatchObject({name:'AbortError'});
  expect(host.paused).toBe(true);
  expect(session.media).toBe(retained);
  expect(session.isStopped).toBe(true);
  expect(session.time).toBe(0);
});

test('unknown streaming duration does not conceal advancing time or invent an end', () => {
  globalThis.Audio = Media as unknown as typeof Audio;
  const session = new PlaybackSession(async () => new Blob(['audio']), () => {}, () => {}); sessions.push(session);
  const host = new Media(); host.src = 'stream'; host.duration = Infinity; host.paused = false;
  Object.assign(host, { buffered: { length: 1, end: () => 90 } });
  session.attach(host as unknown as HTMLMediaElement); host.advance(65);
  expect(session.time).toBe(65); expect(session.duration).toBe(0); expect(session.playing).toBe(true);
  host.duration = 180; expect(session.duration).toBe(180);
  host.duration = NaN; expect(session.duration).toBe(180);
});

test('streaming pause preserves known duration without treating buffered length as the total', async () => {
  let resolve!: (blob: Blob) => void;
  const { session, host } = setup(() => new Promise(r => { resolve = r; }));
  host.duration = Infinity;
  Object.assign(host, { buffered: { length: 1, end: () => 70 } });
  session.toggle();
  expect(session.time).toBe(42); expect(session.duration).toBe(3600);
  resolve(new Blob(['audio'])); await flush();
  expect(session.paused).toBe(true);
});

test('retained metadata updates unknown total without replacing or pausing native media', async () => {
  globalThis.Audio = Media as unknown as typeof Audio;
  let changes=0;
  const session=new PlaybackSession(async()=>new Blob(['audio']),()=>changes++,()=>{});sessions.push(session);
  const host=new Media();host.src='stream';host.duration=Infinity;host.paused=false;
  session.attach(host as unknown as HTMLMediaElement);host.advance(10);await flush();
  expect(session.duration).toBe(3600);expect(session.time).toBe(10);
  expect(session.media).toBe(host as unknown as HTMLMediaElement);expect(host.paused).toBe(false);
  const probe=Media.instances.at(-1)!;expect(probe.preload).toBe('metadata');expect(probe.paused).toBe(true);expect(probe.src).toBe('');
  expect(changes).toBeGreaterThan(1);
});

test('failed or replaced metadata probes cannot fail playback or leak a stale duration', async () => {
  class Probe extends Media { override load() {} }
  globalThis.Audio=Probe as unknown as typeof Audio;
  let failures=0;
  const session=new PlaybackSession(async()=>new Blob(['audio']),()=>{},()=>failures++);sessions.push(session);
  const host=new Media();host.src='first-stream';host.duration=Infinity;host.paused=false;
  session.attach(host as unknown as HTMLMediaElement);await flush();
  const failed=Media.instances.at(-1)!;failed.dispatchEvent(new Event('error'));
  expect(failed.src).toBe('');expect(session.duration).toBe(0);expect(host.paused).toBe(false);
  const second=new Media();second.src='second-stream';second.duration=Infinity;second.paused=false;
  session.attach(second as unknown as HTMLMediaElement);await flush();const pending=Media.instances.at(-1)!;
  session.dispose();pending.duration=999;pending.dispatchEvent(new Event('loadedmetadata'));
  expect(pending.src).toBe('');expect(session.duration).toBe(0);expect(failures).toBe(0);
});

test('replacement ignores stale payload and aborts its retention', async () => {
  const resolvers: ((blob: Blob) => void)[] = []; const signals: AbortSignal[] = [];
  const { session } = setup((_, s) => { signals.push(s); return new Promise(r => { resolvers.push(r); }); });
  session.toggle(); const old = session.media as unknown as Media;
  const next = new Media(); next.src = 'next.wav'; session.attach(next as unknown as HTMLMediaElement);
  expect(signals[0].aborted).toBe(true); expect(signals[1].aborted).toBe(false);
  resolvers[0](new Blob(['old'])); resolvers[1](new Blob(['next'])); await flush();
  expect(session.media).toBe(next as unknown as HTMLMediaElement); expect(old.paused).toBe(true); expect(old.src).toBe('');
});

test('revoked source and rejected play report recovery without false playing', async () => {
  const first = setup(async () => { throw Error('revoked'); }); first.session.toggle(); await flush();
  expect(first.failures()).toBe(1); expect(first.session.playing).toBe(false);
  const second = setup(); second.session.toggle(); await flush();
  (second.session.media as unknown as Media).failPlay = true; second.session.toggle(); await flush();
  expect(second.failures()).toBe(1); expect(second.session.playing).toBe(false); expect(second.session.paused).toBe(true);
});

test('an older rejected play promise cannot cancel a newer resume', async () => {
  const { session, failures } = setup(); session.toggle(); await flush();
  const owned = session.media as unknown as Media;
  const originalPlay = owned.play.bind(owned); let reject!: (error: Error) => void;
  owned.play = () => { void originalPlay(); return new Promise((_, r) => { reject = r; }); };
  session.toggle(); session.toggle(); owned.play = originalPlay; session.toggle();
  reject(new Error('Aborted by intervening pause')); await flush(); owned.advance(1);
  expect(session.playing).toBe(true); expect(session.paused).toBe(false); expect(failures()).toBe(0);
});

// Exercise the generated standalone distribution directly.
const userscript = readFileSync(new URL('../userscript/chatgpt-audio-controls.user.js', import.meta.url), 'utf8');
const userscriptSession = new Function(`${userscript.slice(userscript.indexOf('class PlaybackSession {'), userscript.indexOf('\n  // src/', userscript.indexOf('class PlaybackSession {')))}; return PlaybackSession;`)() as typeof PlaybackSession;
for (const [distribution, Session] of [['extension', PlaybackSession], ['userscript', userscriptSession]] as const) {
  test(`${distribution}: seeking during resume measures progress from the new position`, async () => {
    const { session, host, failures } = setup(undefined, Session);
    host.currentTime = 60;
    session.toggle(); await flush();
    const owned = session.media as unknown as Media;
    session.toggle();
    expect(session.loading).toBe(true);
    session.seek(0);
    owned.advance(0); // A seek's timeupdate alone is not playback progress.
    expect(session.loading).toBe(true);
    owned.advance(.25);
    expect(session.playing).toBe(true);
    expect(session.loading).toBe(false);
    // Also ensure a forward seek cannot itself satisfy a new resume attempt.
    session.toggle(); session.toggle(); session.seek(90); owned.advance(0);
    expect(session.loading).toBe(true);
    owned.advance(.25);
    expect(session.playing).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 15100));
    expect(failures()).toBe(0);
    expect(owned.paused).toBe(false);
  }, 20000);
}

test('retention readiness is once per current session, independent of playback completion', async () => {
  const jobs: { resolve: (blob: Blob) => void; reject: (error: Error) => void }[] = [];
  const events: boolean[] = [];
  const session = new PlaybackSession(() => new Promise((resolve, reject) => jobs.push({ resolve, reject })), () => {}, () => {}, value => events.push(value));
  sessions.push(session);
  const first = new Media(); first.src = 'first.wav'; first.paused = false;
  session.attach(first as unknown as HTMLMediaElement);
  const second = new Media(); second.src = 'second.wav'; second.paused = false;
  session.attach(second as unknown as HTMLMediaElement);
  jobs[0].resolve(new Blob(['stale'])); await flush(); expect(events.filter(Boolean)).toHaveLength(0);
  jobs[1].resolve(new Blob(['complete'])); await flush(); expect(events.filter(Boolean)).toHaveLength(1); expect(second.ended).toBe(false);
  session.attach(second as unknown as HTMLMediaElement); await session.blob(); await flush(); expect(events.filter(Boolean)).toHaveLength(1);
  const third = new Media(); third.src = 'third.wav'; session.attach(third as unknown as HTMLMediaElement);
  jobs[2].reject(new Error('aborted')); await flush(); expect(events.filter(Boolean)).toHaveLength(1);
  const fourth = new Media(); fourth.src = 'fourth.wav'; session.attach(fourth as unknown as HTMLMediaElement); session.dispose();
  jobs[3].resolve(new Blob(['disposed'])); await flush(); expect(events.filter(Boolean)).toHaveLength(1); expect(events.at(-1)).toBe(false);
});
