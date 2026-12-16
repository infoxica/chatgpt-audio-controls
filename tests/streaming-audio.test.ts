import { expect, test } from 'bun:test';
import { StreamingAudioCapture } from '../src/content/streaming-audio';

function captureClock() {
  const set = globalThis.setTimeout, clear = globalThis.clearTimeout;
  let now = 0, id = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  globalThis.setTimeout = ((run: () => void, delay: number) => {
    timers.set(++id, { at: now + delay, run }); return id;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((key: number) => { timers.delete(key); }) as typeof clearTimeout;
  return {
    advance(ms: number) { now += ms; for (const [key, timer] of timers) if (timer.at <= now) { timers.delete(key); timer.run(); } },
    restore() { globalThis.setTimeout = set; globalThis.clearTimeout = clear; },
  };
}

test('capture expiry cancels only retention and then honors native cancellation', async () => {
  const clock = captureClock();
  try {
    const capture = new StreamingAudioCapture(), host = new AbortController();
    const request = capture.begin(host.signal);
    clock.advance(60000);
    await expect(request.promise).rejects.toThrow('timed out');
    expect(request.retentionController.signal.aborted).toBe(true);
    expect(request.controller.signal.aborted).toBe(false);
    host.abort();
    expect(request.controller.signal.aborted).toBe(true);
  } finally { clock.restore(); }
});

test('advancing capture can exceed one minute; late completion cannot revive expired retention', async () => {
  const clock = captureClock();
  try {
    const capture = new StreamingAudioCapture(), request = capture.begin();
    for (let i=0;i<3;i++) { clock.advance(59000); capture.progress(request); }
    expect(request.retentionController.signal.aborted).toBe(false);
    const blob = new Blob(['complete audio']); capture.complete(request, Promise.resolve(blob));
    expect(await request.promise).toBe(blob);
    clock.advance(60000);
    expect(request.controller.signal.aborted).toBe(false);
    const expired = capture.begin(); clock.advance(60000);
    capture.complete(expired, Promise.resolve(blob));
    await expect(expired.promise).rejects.toThrow('timed out');
    capture.clearExcept();
  } finally { clock.restore(); }
});

test('a native pause retains capture until expiry or explicit session replacement', async () => {
  const clock = captureClock();
  try {
    const capture = new StreamingAudioCapture(), host = new AbortController();
    const request = capture.begin(host.signal); host.abort();
    expect(request.controller.signal.aborted).toBe(false);
    clock.advance(60000);
    expect(request.controller.signal.aborted).toBe(true);
    const next = capture.begin(); capture.clearExcept();
    expect(next.controller.signal.aborted).toBe(true);
    expect(next.retentionController.signal.aborted).toBe(true);
  } finally { clock.restore(); }
});

test('MediaSource retains its request through immediate host cleanup', async () => {
  const capture = new StreamingAudioCapture();
  const request = capture.begin();
  capture.register({}, 'blob:first');
  const retained = capture.retain('blob:first')!;
  const payload = new Blob(['first audio']);
  capture.complete(request, Promise.resolve(payload));
  expect(await retained).toBe(payload);
  capture.clearExcept();
});

test('MediaSource created before fetch binds once and ignores later responses', async () => {
  const capture = new StreamingAudioCapture();
  capture.register({}, 'blob:first');
  const retained = capture.retain('blob:first')!;
  const first = capture.begin(), second = capture.begin();
  capture.complete(second, Promise.resolve(new Blob(['second'])));
  capture.complete(first, Promise.resolve(new Blob(['first'])));
  expect(await (await retained).text()).toBe('first');
  capture.clearExcept();
});

test('concurrent speech requests match stream bytes rather than completion order', async () => {
  const capture = new StreamingAudioCapture();
  const first = capture.begin(), second = capture.begin(), source = {}, buffer = {};
  capture.register(source, 'blob:second'); capture.addBuffer(source, buffer);
  const bytes = new Uint8Array(4096).fill(2);
  capture.append(buffer, bytes.subarray(0, 2048));
  capture.complete(second, Promise.resolve(new Blob([bytes])));
  capture.complete(first, Promise.resolve(new Blob([new Uint8Array(4096).fill(1)])));
  expect(new Uint8Array(await (await capture.retain('blob:second')!).arrayBuffer())[0]).toBe(2);
  capture.clearExcept();
});

test('stream identity follows a tagged view before play without waiting for a cancelled fetch', async () => {
  const capture = new StreamingAudioCapture();
  const cancelled = capture.begin(undefined, { message:'b', cancelled:true });
  const speech = { message:'c', cancelled:false };
  const current = capture.begin(undefined, speech);
  const source = {}, buffer = {};
  capture.register(source, 'blob:replacement');
  capture.addBuffer(source, buffer);
  const response = new Response(new Uint8Array([3,4,5]));
  capture.trackResponse(response, current);
  const bytes = new Uint8Array(await response.arrayBuffer());
  capture.append(buffer, bytes.subarray(0,2));
  expect(current.claimed).toBe(false);
  expect(await capture.identify('blob:replacement')).toBe(speech);
  expect(cancelled.claimed).toBe(false);
  const payload = new Blob([bytes]);
  capture.complete(current, Promise.resolve(payload));
  expect(await capture.retain('blob:replacement')!).toBe(payload);
  capture.clearExcept();
});

test('an ambiguous stream times out without claiming either matching recording', async () => {
  const clock = captureClock();
  try {
    const capture = new StreamingAudioCapture(), source = {}, buffer = {};
    const bytes = new Uint8Array(4096);
    const requests = ['b','c'].map(message => capture.begin(undefined,{message,cancelled:message==='b'}));
    for (const request of requests) capture.complete(request, Promise.resolve(new Blob([bytes])));
    capture.register(source,'blob:ambiguous');
    capture.addBuffer(source,buffer);
    const pending = capture.identify('blob:ambiguous');
    capture.append(buffer,bytes);
    await Promise.all(requests.map(r => r.promise));
    clock.advance(2500);
    expect(await pending).toBeUndefined();
    expect(requests.some(r => r.claimed)).toBe(false);
    capture.clearExcept();
  } finally { clock.restore(); }
});

test('mismatched payloads and replaced pending sessions cannot become playable', async () => {
  const capture = new StreamingAudioCapture();
  const request = capture.begin(), source = {}, buffer = {};
  capture.register(source, 'blob:mismatch'); capture.addBuffer(source, buffer);
  capture.append(buffer, new Uint8Array([1, 2, 3]));
  capture.complete(request, Promise.resolve(new Blob([new Uint8Array([4, 5, 6])])));
  await expect(capture.retain('blob:mismatch')!).rejects.toThrow('mismatch');
  const next = capture.begin(); capture.register({}, 'blob:replaced');
  const retained = capture.retain('blob:replaced')!;
  capture.clearExcept();
  expect(next.controller.signal.aborted).toBe(true);
  await expect(retained).rejects.toThrow('replaced');
});
