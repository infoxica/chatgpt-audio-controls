document.querySelector("button").onclick = async () => {
  document.querySelector("pre").textContent = "";
  const result = await chrome.runtime.sendMessage({ type: "word-poc-gate" });
  document.querySelector("pre").textContent = JSON.stringify(result);
};
