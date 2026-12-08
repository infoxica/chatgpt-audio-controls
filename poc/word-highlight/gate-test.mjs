import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import {peakRendererBytes} from "./peak.mjs";
const dir = resolve("build/word-highlight-extension");
const ctx = await chromium.launchPersistentContext("", {
  headless: true,
  channel: process.env.POC_CHANNEL || "chromium",
  args: [
    "--disable-extensions-except=" + dir,
    "--load-extension=" + dir,
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--disable-background-networking",
  ],
});
try {
  const sw =
    ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  await ctx.setOffline(true);
  const page = await ctx.newPage();
  await page.goto(new URL("gate.html", sw.url()).href);

  const runs = [];
  for (const kind of ["cold", "warm"]) {
    await page.getByRole("button").click();
    await page.waitForFunction(
      () => document.querySelector("pre").textContent.length > 0,
      null,
      { timeout: 150000 },
    );
    const r = JSON.parse(await page.locator("pre").innerText());
    console.log(kind, JSON.stringify(r));
    if (
      r.error ||
      !r.words?.length ||
      r.words.length < 3 ||
      r.words.some(
        ({ timestamp: [s, e] }, i) =>
          !Number.isFinite(s) ||
          !Number.isFinite(e) ||
          e <= s ||
          (i && s < r.words[i - 1].timestamp[0]),
      )
    )
      throw Error("Word timestamp gate failed");
    runs.push({kind,...r,peakRendererBytes:await peakRendererBytes(ctx)});
  }
  await writeFile(
    "build/word-gate-" + (process.env.POC_CHANNEL || "chromium") + ".json",
    JSON.stringify(runs, null, 2),
  );
  await page.goto(new URL('demo.html',sw.url()).href);
  await page.bringToFront();
  await page.locator('audio').evaluate(a=>a.play());
  await page.waitForFunction(()=>CSS.highlights.get('cgpt-word-poc')?.size,null,{timeout:15000});
  console.log("Interactive offline listening demo passed.");
  await page.waitForFunction(async()=>(await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})).length===0,null,{timeout:45000,polling:1000});
  console.log("Idle offscreen document released.");
} finally {
  await ctx.close();
}
