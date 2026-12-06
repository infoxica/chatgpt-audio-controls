import "./background/worker.js";
import {ensureDocument} from "./broker.js";
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (
    m.type !== "word-poc-gate" ||
    s.id !== chrome.runtime.id ||
    !["gate.html","demo.html"].some(path=>s.url===chrome.runtime.getURL(path))
  )
    return;
  (async () => {
    await ensureDocument();
    return chrome.runtime.sendMessage({ target: "inference-gate" });
  })().then(reply, (e) => reply({ error: String(e) }));
  return true;
});
