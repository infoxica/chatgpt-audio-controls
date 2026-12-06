import { chromium, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch();
const ctx = await browser.newContext();
const html = `<article data-message-author-role="assistant" data-message-id="selected"><p>We're <a href="#">ready</a>, <code>skip()</code> ready again.</p></article><article data-message-author-role="assistant" data-message-id="latest">Wrong reply.</article><script type=module>
import {createWordPlayer} from './player.js';
window.state={session:1,media:{},root:null,time:0,paused:true,stop:false,ended:false,blob:async()=>new Blob(['fixture'])};
window.notes=[];window.jobs=[];window.send=(type,extra)=>window.postMessage({channel:'word-poc-bridge',type,...extra},location.origin);
onmessage=e=>{if(e.data.channel==='word-poc-page'&&e.data.type==='audio')jobs.push(e.data.id)};
window.player=createWordPlayer(()=>state,msg=>notes.push(msg),()=>player.update());send('enabled',{value:true});
</script>`;
await ctx.route("https://fixture.test/**", async (r) => {
  const name = new URL(r.request().url()).pathname.slice(1);
  if (["player.js", "alignment.js"].includes(name))
    return r.fulfill({
      contentType: "text/javascript",
      body: await readFile(new URL("./" + name, import.meta.url)),
    });
  return r.fulfill({ contentType: "text/html", body: html });
});
const mark = (p) =>
  p.evaluate(
    () =>
      Array.from(CSS.highlights.get("cgpt-word-poc") || [])[0]?.toString() ||
      "",
  );
async function fixture() {
  const p = await ctx.newPage();
  await p.goto("https://fixture.test/");
  await p.bringToFront();
  await expect.poll(() => p.evaluate(() => notes.length)).toBe(1);
  await p.evaluate(() => {
    state.root = document.querySelector("article");
    player.update();
  });
  await expect.poll(() => p.evaluate(() => jobs.length)).toBe(1);
  return p;
}
try {
  const page = await fixture();
  const words = ["We're", "ready", "ready", "again"].map((text, i) => ({
    text,
    timestamp: [i, i + 0.7],
  }));
  await page.evaluate((words) => send("batch", { id: jobs[0], words }), words);
  await expect.poll(() => mark(page)).toBe("We're");
  const selection = async (time, expected) => {
    await page.evaluate((t) => {
      state.time = t;
      player.update();
    }, time);
    await expect.poll(() => mark(page)).toBe(expected);
  };
  await selection(1.3, "ready");
  await selection(1.9, "");
  await selection(3.4, "again");
  await selection(0.4, "We're");
  await page.evaluate(() => {
    const old = state.root;
    old.replaceWith(old.cloneNode(true));
    player.update();
  });
  await expect.poll(() => mark(page)).toBe("We're");
  await page.evaluate(() => {
    state.stop = true;
    state.time = 0;
    player.update();
  });
  await expect.poll(() => mark(page)).toBe("");
  await page.evaluate(() => {
    state.stop = false;
    player.update();
  });
  await expect.poll(() => mark(page)).toBe("We're");
  const second = await fixture();
  const old = await page.evaluate(() => jobs[0]);
  await second.evaluate(({ old, words }) => send("batch", { id: old, words }), {
    old,
    words,
  });
  await expect.poll(() => mark(second)).toBe("");
  await page.bringToFront();
  await page.evaluate(() => {
    state.root = null;
    state.session++;
    player.update();
    send("batch", {
      id: jobs[0],
      words: [{ text: "Wrong", timestamp: [0, 2] }],
    });
  });
  await expect.poll(() => mark(page)).toBe("");
  await page.evaluate(() => {
    send("enabled", { value: false });
    history.pushState({}, "", "/other");
    player.update();
  });
  await expect.poll(() => mark(page)).toBe("");
  console.log(
    "Passed missing association, selected reply, code exclusion, gaps, pause/seek, Stop/replay, DOM replacement, other tab, superseded session and disable.",
  );
} finally {
  await browser.close();
}
