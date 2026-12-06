let active, creating;
export async function ensureDocument() {
  if (!creating)
    creating = (async () => {
      if (
        !(
          await chrome.runtime.getContexts({
            contextTypes: ["OFFSCREEN_DOCUMENT"],
          })
        ).length
      )
        await chrome.offscreen.createDocument({
          url: "offscreen.html",
          reasons: ["BLOBS", "WORKERS"],
          justification: "Transcribe retained English audio locally.",
        });
    })().finally(() => {
      creating = null;
    });
  await creating;
}
const forward = (type, data) =>
  chrome.runtime.sendMessage({ target: "word-offscreen", type, ...data });
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "word-poc") return;
  const s = port.sender;
  if (
    s.id !== chrome.runtime.id ||
    s.frameId !== 0 ||
    !s.documentId ||
    !s.tab ||
    new URL(s.url).origin !== "https://chatgpt.com"
  ) {
    port.disconnect();
    return;
  }
  let j = null,
    closed = false,
    busy = false;
  function cancel() {
    closed = true;
    if (j === active && j) {
      active = null;
      void forward("cancel", { id: j.jobId }).catch(() => {});
    }
  }
  port.onDisconnect.addListener(cancel);
  port.onMessage.addListener(async (m) => {
    try {
      if (busy) throw Error();
      busy = true;
      if (m.type === "start") {
        if (
          j ||
          typeof m.id !== "string" ||
          !/^[a-f0-9-]{36}$/.test(m.id) ||
          !Number.isSafeInteger(m.session) ||
          !Number.isInteger(m.size) ||
          m.size < 1 ||
          m.size > 67108864
        )
          throw Error();
        const [tab] = await chrome.tabs.query({
          active: true,
          lastFocusedWindow: true,
        });
        if (
          closed ||
          tab?.id !== s.tab.id ||
          !(await chrome.storage.local.get("wordPocEnabled")).wordPocEnabled
        )
          throw Error();
        await ensureDocument();
        if (closed) return;
        active?.port.disconnect();
        j = active = { id: m.id, jobId: crypto.randomUUID(), size: m.size, seq: 0, received: 0, port };
        if (!(await forward("start", { id: j.jobId, size: j.size }))?.ok)
          throw Error();
      } else {
        if (
          !j ||
          active !== j ||
          m.id !== j.id ||
          m.seq !== j.seq ||
          j.finished
        )
          throw Error();
        if (m.type === "chunk") {
          if (
            typeof m.data !== "string" ||
            !m.data.length ||
            m.data.length > 65536
          )
            throw Error();
          j.received += atob(m.data).length;
          if (j.received > j.size) throw Error();
          const ack = await forward("chunk", { id: j.jobId, data: m.data });
          if (!ack?.ok) throw Error();
          j.seq++;
        } else if (m.type === "finish" && j.received === j.size) {
          j.finished = true;
          if (!(await forward("finish", { id: j.jobId }))?.ok) throw Error();
          return;
        } else throw Error();
      }
      if (!closed && j === active)
        port.postMessage({ type: "ack", id: j.id, seq: j.seq });
    } catch {
      cancel();
      port.disconnect();
    } finally {
      busy = false;
    }
  });
});
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (
    s.id !== chrome.runtime.id ||
    s.url !== chrome.runtime.getURL("offscreen.html")
  )
    return;
  if (m.type === "word-idle" && !active && !creating) {
    void chrome.offscreen.closeDocument().catch(() => {});
    return;
  }
  if(m.target!=="word-result")return;
  if (active && active.jobId === m.id) {
    try {
      active.port.postMessage({...m,id:active.id});
      reply({accepted:true});
    } catch { reply({accepted:false});active=null; }
    if (m.type === "done" || m.type === "error") active = null;
  } else reply({accepted:false});
});
