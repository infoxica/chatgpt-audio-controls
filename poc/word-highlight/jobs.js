import { trimQuietEdges } from "./quiet.js";
let job, engine, idle, transferTimer;
const send = (type, id, extra = {}) =>
  chrome.runtime
    .sendMessage({ target: "word-result", type, id, ...extra })
    .catch(() => {});
function idleLater() {
  clearTimeout(idle);
  idle = setTimeout(() => {
    engine?.terminate();
    engine = null;
    void chrome.runtime.sendMessage({ type: "word-idle" });
  }, 30000);
}
function cancel() {
  clearTimeout(transferTimer);
  job = null;
  engine?.terminate();
  engine = null;
  idleLater();
}
function expectChunk(id) {
  clearTimeout(transferTimer);
  transferTimer=setTimeout(()=>{
    if(job?.id===id){void send('error',id);cancel()}
  },15000);
}
function recognize(pcm) {
  engine ??= new Worker("inference.js", { type: "module" });
  return new Promise((resolve, reject) => {
    engine.onmessage = (e) =>
      e.data.error ? reject(Error(e.data.error)) : resolve(e.data);
    engine.onerror = (e) => reject(Error(e.message));
    engine.postMessage({ pcm }, [pcm.buffer]);
  });
}
export async function checkFixture() {
  if (job) throw Error("Another analysis is active");
  const current = (job = { id: "fixture" });
  clearTimeout(idle);
  try {
    const bytes = await (await fetch("focus.wav")).arrayBuffer();
    const decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
      bytes,
    );
    if (job !== current) throw Error("Analysis cancelled");
    return await recognize(decoded.getChannelData(0).slice());
  } finally {
    if (job === current) {
      job = null;
      idleLater();
    }
  }
}
async function analyze(j) {
  try {
    const context = new OfflineAudioContext(1, 1, 16000);
    const audio = await context.decodeAudioData(
      await new Blob(j.parts).arrayBuffer(),
    );
    j.parts = [];
    if (job !== j) return;
    if (audio.duration > 900) throw Error("Clip exceeds 15 minutes");
    const pcm = audio.getChannelData(0).slice();
    for (let c = 1; c < audio.numberOfChannels; c++) {
      const channel = audio.getChannelData(c);
      for (let i = 0; i < pcm.length; i++) pcm[i] += channel[i];
    }
    if (audio.numberOfChannels > 1)
      for (let i = 0; i < pcm.length; i++) pcm[i] /= audio.numberOfChannels;
    let lastEnd = 0;
    for (let begin = 0; begin < audio.duration; begin += 20) {
      if (job !== j) return;
      const from = Math.max(0, begin - 2),
        end = Math.min(audio.duration, begin + 22);
      const part = pcm.slice(from * 16000, Math.ceil(end * 16000));
      const result = await recognize(part);
      if (job !== j) return;
      const words = [];
      for (const w of result.words) {
        const [a, b] = w.timestamp;
        if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) continue;
        const s = a + from,
          e = b + from,
          mid = (s + e) / 2;
        if (mid < begin || mid >= begin + 20 || e <= lastEnd) continue;
        const interval = trimQuietEdges(pcm, Math.max(s, lastEnd), e);
        if (interval) {
          words.push({ text: w.text, timestamp: interval });
          lastEnd = interval[1];
        }
      }
      if(!(await send("batch", j.id, { words }))?.accepted)break;
    }
    if (job === j) await send("done", j.id);
  } catch {
    if (job === j) await send("error", j.id);
  } finally {
    if (job === j) {
      job = null;
      idleLater();
    }
  }
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (
    m.target !== "word-offscreen" ||
    s.id !== chrome.runtime.id ||
    s.url !== chrome.runtime.getURL("background.js")
  )
    return;
  if (m.type === "start") {
    if (job) cancel();
    clearTimeout(idle);
    job = { id: m.id, parts: [] };
    expectChunk(m.id);
    reply({ ok: true });
    return;
  }
  if (job?.id !== m.id) {
    reply({ ok: false });
    return;
  }
  if (m.type === "chunk"){
    job.parts.push(Uint8Array.from(atob(m.data), (c) => c.charCodeAt(0)));
    expectChunk(m.id);
  }
  if (m.type === "cancel") cancel();
  if (m.type === "finish") {clearTimeout(transferTimer);void analyze(job)}
  reply({ ok: true });
});
