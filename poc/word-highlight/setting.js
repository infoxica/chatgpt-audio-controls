const toggle = document.querySelector("#word-poc-enabled");
toggle.checked =
  (await chrome.storage.local.get("wordPocEnabled")).wordPocEnabled === true;
toggle.onchange = () =>
  chrome.storage.local.set({ wordPocEnabled: toggle.checked });
