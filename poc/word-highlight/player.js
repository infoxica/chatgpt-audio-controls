import { align, indexText, normalize } from "./alignment.js";
export function createWordPlayer(read, status, refresh) {
  const post = (type, extra = {}) =>
    window.postMessage(
      { channel: "word-poc-page", type, ...extra },
      location.origin,
    );
  let enabled = false,
    job = null,
    frame = 0,
    reportedMissing = -1;
  function clear() {
    CSS.highlights?.delete("cgpt-word-poc");
  }
  function cancel() {
    if (job) {
      post("cancel", { id: job.id });
      job.observer?.disconnect();
      job = null;
    }
    cancelAnimationFrame(frame);
    frame = 0;
    clear();
  }
  function remap(j) {
    const root = j.root.querySelector(".markdown") || j.root;
    j.tokens = indexText(root);
    j.map = align(
      j.tokens.map((t) => t.word),
      j.words.map((w) => normalize(w.text)),
    );
    j.last = -1;
    clear();
  }
  function paint() {
    frame = 0;
    const state = read(),
      j = job;
    if (!j || j.session !== state.session || location.pathname !== j.path) {
      cancel();
      return;
    }
    if (!j.root.isConnected || j.root.dataset.messageId !== j.message) {
      const replacement = document.querySelector(
        '[data-message-author-role="assistant"][data-message-id="' +
          CSS.escape(j.message) +
          '"]',
      );
      if (!replacement) {
        clear();
        j.last = -1;
        return;
      }
      j.observer.disconnect();
      j.root = replacement;
      j.observer.observe(replacement, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      remap(j);
    }
    const time = state.time;
    let low = 0,
      high = j.words.length;
    while (low < high) {
      const m = (low + high) >> 1;
      if (j.words[m].timestamp[1] <= time) low = m + 1;
      else high = m;
    }
    const index =
      !state.stop &&
      !state.ended &&
      !document.hidden &&
      j.words[low]?.timestamp[0] <= time
        ? j.map.get(low)
        : -1;
    if (index !== j.last) {
      j.last = index;
      clear();
      const t = j.tokens[index];
      if (t?.node.isConnected) {
        const r = new Range();
        r.setStart(t.node, t.start);
        r.setEnd(t.node, t.end);
        CSS.highlights.set("cgpt-word-poc", new Highlight(r));
      }
    }
    if (
      !state.paused &&
      !state.stop &&
      !state.ended &&
      !document.hidden &&
      j.words.length
    )
      frame = requestAnimationFrame(paint);
  }
  function tick() {
    if (!frame && job) frame = requestAnimationFrame(paint);
  }
  async function sendBlob(j) {
    const blob = await read().blob();
    if (job !== j) return;
    if (!blob.size || blob.size > 64 * 1024 * 1024)
      throw Error("Audio exceeds the POC size limit.");
    j.pendingBlob=blob;
    submitIfFocused();
  }
  function submitIfFocused(){
    const j=job;
    if(!j?.pendingBlob||document.hidden||!document.hasFocus())return;
    // Blob is structured-cloned in the page only. The isolated bridge streams slices.
    post("audio", { id: j.id, session: j.session, blob:j.pendingBlob });
    j.pendingBlob=null;
  }
  function update() {
    if (!enabled) return false;
    const s = read();
    if (job && job.session !== s.session) cancel();
    if (!s.media || s.stop || s.ended) {
      clear();
      if (job) job.last = -1;
      return true;
    }
    if (!job && !document.hidden && document.hasFocus()) {
      const root = s.root;
      if (!root?.isConnected || !root.dataset.messageId) {
        if (reportedMissing !== s.session) {
          reportedMissing = s.session;
          status("Word highlighting could not identify this reply.");
        }
        return true;
      }
      const j = (job = {
        id: crypto.randomUUID(),
        session: s.session,
        root,
        path: location.pathname,
        message: root.dataset.messageId,
        words: [],
        tokens: [],
        map: new Map(),
        last: -1,
      });
      j.observer = new MutationObserver(() => {
        if (job === j) {
          remap(j);
          tick();
        }
      });
      j.observer.observe(root, {
        childList: true,
        characterData: true,
        subtree: true,
      });
      status("Preparing word timings");
      sendBlob(j).catch(() => {
        if (job === j) status("Word timings unavailable for this audio.");
      });
    }
    tick();
    return true;
  }
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || m?.channel !== "word-poc-bridge") return;
    if (m.type === "enabled") {
      enabled =
        m.value === true && typeof Highlight === "function" && !!CSS.highlights;
      if (!enabled) cancel();
      refresh();
      return;
    }
    if (!job || m.id !== job.id) return;
    if (m.type === "error") {
      status("Word timings unavailable for this audio.");
      return;
    }
    if (m.type === "batch" && Array.isArray(m.words) && m.words.length <= 512) {
      let previous = job.words.at(-1)?.timestamp[1] || 0;
      for (const word of m.words) {
        if (
          typeof word?.text !== "string" ||
          word.text.length > 256 ||
          !Array.isArray(word.timestamp)
        )
          return;
        const [start, end] = word.timestamp;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start < previous ||
          end <= start ||
          end > 901
        )
          return;
        previous = end;
      }
      job.words.push(...m.words);
      remap(job);
      tick();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clear();
    if (job) job.last = -1;
    tick();
  });
  window.addEventListener("pagehide", cancel);
  window.addEventListener("focus",()=>{submitIfFocused();refresh()});
  post("settings");
  return { update, cancel };
}
