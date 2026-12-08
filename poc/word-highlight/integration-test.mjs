import { chromium, expect } from "@playwright/test";
import { readFile, writeFile, mkdir, cp } from "node:fs/promises";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import {peakRendererBytes} from './peak.mjs';

let dir = path.resolve("build/word-highlight-extension");
const missingModel=process.env.POC_MISSING_MODEL==="1";
if(missingModel){
  const incomplete=path.resolve("build/word-highlight-missing-model");
  await cp(dir,incomplete,{recursive:true,filter:file=>!file.endsWith("encoder_model_quantized.onnx")});
  dir=incomplete;
}
const channel = process.env.POC_CHANNEL || "chromium";
const out = path.resolve("build/word-demo-" + channel);
await mkdir(out, { recursive: true });
const phrase =
  "Take a quiet breath. Write one clear sentence. Take another breath and read it again.";
const long = process.env.POC_LONG === "1";
const text = long
  ? await readFile("build/word-fixtures/long.txt", "utf8")
  : phrase;
const wave = await readFile(
  long
    ? "build/word-fixtures/long.wav"
    : new URL("./focus.wav", import.meta.url),
);
let html = await readFile("scripts/fixtures/website-demo.html", "utf8");
html = html
  .replace(/\{\{(\w+)\}\}/g, (_, name) =>
    renderToStaticMarkup(React.createElement(icons[name], { size: 18 })),
  )
  .replace(
    /<article class="writing">[\s\S]*?<\/article>/,
    '<article><div class="writing" data-message-id="focus" data-message-author-role="assistant"><div class="markdown"><p>' +
      text.replace("clear", '<a href="#clear">clear</a>') +
      "</p></div></div>",
  )
  .replace('id="read"', 'id="read" data-testid="voice-play-turn-action-button"')
  .replace(
    "</div></main>",
    '</div></article><article hidden><div data-message-id="other" data-message-author-role="assistant">A different reply.</div></article></main>',
  )
  .replace(
    "Write a short guide to a calm and focused morning routine.",
    "Give me a short reminder to focus.",
  )
  .replace(
    /<script>[\s\S]*?<\/script>/,
    '<script>read.onclick=async()=>{const bytes=Uint8Array.from(atob("' +
      wave.toString("base64") +
      '"),c=>c.charCodeAt(0));audio.src=URL.createObjectURL(new Blob([bytes],{type:"audio/wav"}));await audio.play()}</script>',
  );
const context = await chromium.launchPersistentContext("", {
  channel,
  headless: true,
  ignoreDefaultArgs: ["--disable-extensions"],
  viewport: { width: 1920, height: 1080 },
  recordVideo: long||process.env.POC_VIDEO!=='1'
    ? undefined
    : { dir: out, size: { width: 1920, height: 1080 } },
  args: [
    "--enable-unsafe-extension-debugging",
    ...(channel === "chrome"
      ? []
      : ["--disable-extensions-except=" + dir, "--load-extension=" + dir]),
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--disable-background-networking",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
try {
  const bootstrap = await context.newPage();
  let origin;
  if (!context.serviceWorkers().length && channel !== "chromium") {
    const devtools = await context.browser().newBrowserCDPSession();
    const loaded = await devtools
      .send("Extensions.loadUnpacked", { path: dir })
      .catch((e) => console.error(e.message));
    if (loaded?.id) origin = "chrome-extension://" + loaded.id + "/";
  }
  if (!origin)
    origin = (
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker", { timeout: 12000 }))
    ).url();
  const popup = await context.newPage();
  await popup.goto(new URL("/src/popup/index.html", origin).href);
  await popup.locator("#word-poc-enabled").check();
  await expect
    .poll(() =>
      popup.evaluate(
        async () =>
          (await chrome.storage.local.get("wordPocEnabled")).wordPocEnabled,
      ),
    )
    .toBe(true);
  const auto = process.env.POC_AUTO === "1";
  if (auto)
    await popup.evaluate(() =>
      chrome.storage.sync.set({
        "cgpt-ra-settings": { language: "en", autoReadResponses: true },
      }),
    );
  await popup.close();
  const external = [];
  await context.route("**/*", (r) => {
    const u = r.request().url();
    if (u === "https://chatgpt.com/")
      return r.fulfill({
        body: auto
          ? html.replace('data-message-id="focus"', 'data-message-id="history"')
          : html,
        contentType: "text/html",
      });
    if (u.startsWith("http")) {
      external.push(u);
      return r.abort();
    }
    return r.continue();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto("https://chatgpt.com/");
  await page.bringToFront();
  await context.setOffline(true);
  await expect(page.locator("#cgpt-ra-floating-toggle")).toBeVisible();
  await page.evaluate(() => {
    window.measure = {
      request: 0,
      start: 0,
      retained: null,
      first: null,
      complete: null,
      active: 0,
      total: 0,
      wrong: 0,
      words: [],
    };
    const m = window.measure,
      a = document.querySelector("audio");
    let last = 0;
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest("#read")) m.request = performance.now();
      },
      true,
    );
    a.addEventListener("playing", () => {
      if (!m.start) m.start = performance.now();
    });
    addEventListener("message", (e) => {
      const d = e.data;
      if (d.channel === "word-poc-page" && d.type === "audio")
        m.retained = performance.now();
      if (d.channel === "word-poc-bridge" && d.type === "done")
        m.complete = performance.now();
      if (d.channel === "word-poc-bridge" && d.type === "batch")
        m.words.push(...d.words);
      if (d.channel === "word-poc-bridge" && d.type === "error") m.error=true;
    });
    function sample() {
      const t = a.currentTime,
        delta = t - last;
      last = t;
      const r = Array.from(CSS.highlights.get("cgpt-word-poc") || [])[0];
      if (delta > 0 && delta < 0.5) {
        m.total += delta;
        if (r) {
          m.active += delta;
          m.first ??= performance.now();
          if (
            !r.startContainer.parentElement.closest('[data-message-id="focus"]')
          )
            m.wrong++;
        }
      }
      requestAnimationFrame(sample);
    }
    sample();
  });
  if (auto) {
    await page.evaluate(() => {
      const el = document.querySelector('[data-message-id="history"]');
      el.dataset.messageId = "focus";
      el.dataset.isStreaming = "true";
    });
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      document
        .querySelector('[data-message-id="focus"]')
        .removeAttribute("data-is-streaming");
    });
  } else await page.locator("#read").click();
  if(missingModel){
    await page.waitForFunction(()=>window.measure.error,null,{timeout:25000});
    await page.waitForFunction(()=>document.querySelector("audio").ended);
    if(external.length||await page.evaluate(()=>window.measure.words.length))throw Error("Missing asset triggered an external request or stale highlight");
    console.log("Missing local encoder left native playback running through natural completion with no remote retry.");
  }else{
  try {
    await page.waitForFunction(() => window.measure.complete, null, {
      timeout: long ? 170000 : 35000,
    });
  } catch (e) {
    console.error(
      await page.evaluate(() => ({
        m: window.measure,
        focus: document.hasFocus(),
        status: document.body.innerText.slice(-500),
      })),
    );
    throw e;
  }
  if(process.env.POC_MEMORY==='1'){
    const measurement={channel,long,peakRendererBytes:await peakRendererBytes(context)};
    await writeFile(path.join(out,'memory-'+(long?'long':'short')+'.json'),JSON.stringify(measurement));
    console.log(measurement);
  }else{
  await page.waitForFunction(
    () => document.querySelector("audio").ended,
    null,
    { timeout: long ? 175000 : 15000 },
  );
  const first = await page.evaluate(() => ({
    ...window.measure,
    duration: document.querySelector("audio").duration,
  }));
  await writeFile(
    path.join(out, "first-" + (long ? "long" : "short") + ".json"),
    JSON.stringify(first, null, 2),
  );
  await page.evaluate(async () => {
    const a = document.querySelector("audio");
    a.currentTime = 0;
    Object.assign(window.measure, { active: 0, total: 0, first: null });
    await a.play();
  });
  await page.waitForFunction(
    () => CSS.highlights.get("cgpt-word-poc")?.size,
    null,
    { timeout: 5000 },
  );
  await page.screenshot({ path: path.join(out, "replay.png") });
  await page.evaluate(() => {
    const a = document.querySelector("audio");
    a.pause();
    a.currentTime = 1.05;
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        String(Array.from(CSS.highlights.get("cgpt-word-poc") || [])[0] || ""),
      ),
    )
    .not.toBe("");
  await page.evaluate(async () => {
    const a = document.querySelector("audio");
    a.currentTime = 0;
    Object.assign(window.measure, { active: 0, total: 0, first: null });
    await a.play();
    a.playbackRate = 2;
  });
  await page.waitForFunction(
    () => document.querySelector("audio").ended,
    null,
    { timeout: long ? 180000 : 18000 },
  );
  const replay = await page.evaluate(() => ({
    ...window.measure,
    duration: document.querySelector("audio").duration,
  }));
  if (first.wrong || replay.wrong || external.length || !replay.active)
    throw Error(
      "Isolation, offline, or replay check failed: " +
        JSON.stringify({ first, replay, external }),
    );
  const results = { channel, long, auto, first, replay, external };
  if (!long) {
    const downloaded=page.waitForEvent('download',{timeout:6000});
    await page.locator('.cgpt-ra-download').first().evaluate(button=>button.click());
    const file=await downloaded;
    if(!(await readFile(await file.path())).equals(wave))throw Error('Retained download bytes changed');
    await page.evaluate(async()=>{const a=document.querySelector('audio');a.currentTime=.8;await a.play()});
    await page.locator('.cgpt-ra-stop').first().evaluate(button=>button.click());
    await expect.poll(()=>page.evaluate(()=>CSS.highlights.get('cgpt-word-poc')?.size||0)).toBe(0);
    await page.locator('.cgpt-ra-play').first().evaluate(button=>button.click());
    await page.waitForFunction(()=>CSS.highlights.get('cgpt-word-poc')?.size,null,{timeout:6000});
  }
  await writeFile(
    path.join(
      out,
      "results-" + (long ? "long" : "short") + (auto ? "-auto" : "") + ".json",
    ),
    JSON.stringify(results, null, 2),
  );
  console.log(
    JSON.stringify({
      ...first,
      words: first.words.length,
      replayActive: replay.active,
    }),
  );
  const video = page.video();
  if(process.env.POC_ISOLATION==='1'){
    const {checkIsolation}=await import('./isolation.mjs');
    await checkIsolation(context,page);
  }
  await page.close();
  if (video) await video.saveAs(path.join(out, "highlight-demo.webm"));
  }
  }
} finally {
  await context.close();
}
