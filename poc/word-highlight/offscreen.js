import { checkFixture } from "./jobs.js";
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (
    s.id !== chrome.runtime.id ||
    m.target !== "inference-gate" ||
    s.url !== chrome.runtime.getURL("background.js")
  )
    return;
  checkFixture().then(reply, (e) => reply({ error: String(e) }));
  return true;
});
