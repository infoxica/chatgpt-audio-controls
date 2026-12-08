(() => {
  const post = (type, extra = {}) =>
    window.postMessage(
      { channel: "word-poc-bridge", type, ...extra },
      location.origin,
    );
  let enabled = false,
    port = null,
    jobId;
  function close() {
    port?.disconnect();
    port = null;
  }
  async function settings() {
    enabled =
      (await chrome.storage.local.get("wordPocEnabled")).wordPocEnabled ===
      true;
    if (!enabled) close();
    post("enabled", { value: enabled });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.wordPocEnabled) void settings();
  });
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || m?.channel !== "word-poc-page") return;
    if (m.type === "settings") {
      void settings();
      return;
    }
    if (m.type === "cancel" && m.id === jobId) {
      close();
      return;
    }
    if (
      !enabled ||
      m.type !== "audio" ||
      !document.hasFocus() ||
      document.hidden ||
      !(m.blob instanceof Blob) ||
      !m.blob.size ||
      m.blob.size > 67108864 ||
      typeof m.id !== "string" ||
      m.id.length !== 36 ||
      !Number.isSafeInteger(m.session)
    )
      return;
    close();
    jobId = m.id;
    const p = (port = chrome.runtime.connect({ name: "word-poc" }));
    const size = m.blob.size,
      step = 48 * 1024;
    let offset = 0,
      seq = 0;
    p.onMessage.addListener(async (msg) => {
      if (port !== p || msg.id !== m.id) return;
      if (msg.type === "ack" && msg.seq === seq) {
        if (offset === size) {
          p.postMessage({ id: m.id, type: "finish", seq });
          return;
        }
        const bytes = new Uint8Array(
          await m.blob.slice(offset, offset + step).arrayBuffer(),
        );
        if (port !== p) return;
        offset += bytes.length;
        p.postMessage({
          id: m.id,
          type: "chunk",
          seq: seq++,
          data: btoa(String.fromCharCode(...bytes)),
        });
      } else if (msg.type === "batch")
        post("batch", { id: m.id, words: msg.words });
      else if (msg.type === "error" || msg.type === "done") {
        post(msg.type, { id: m.id });
        close();
      }
    });
    p.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (port === p) {
        port = null;
        post("error", { id: m.id });
      }
    });
    p.postMessage({
      type: "start",
      id: m.id,
      session: m.session,
      size,
      mime: m.blob.type,
    });
  });
  window.addEventListener("pagehide", close);
  void settings();
})();
