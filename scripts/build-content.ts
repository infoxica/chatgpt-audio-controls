import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

declare const Bun: any;

async function buildContentScript() {
  const outDir = resolve(__dirname, "../dist/content");
  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true });
  }

  // Compile TypeScript content script with Bun
  const result = await Bun.build({
    entrypoints: [resolve(__dirname, "../src/content/content.ts")],
    outdir: outDir,
    target: "browser",
    define: { __WORD_POC__: "false", __USERSCRIPT__: "false", __PLAYER_CSS__: JSON.stringify(readFileSync(resolve(__dirname, '../src/content/player.css'), 'utf8')) },
    naming: "content.js",
    minify: false,
  });

  if (!result.success) {
    console.error("Content script build failed:", result.logs);
    process.exit(1);
  }

  const bridgeResult = await Bun.build({
    entrypoints: [resolve(__dirname, "../src/content/settings-bridge.ts")],
    outdir: outDir,
    target: "browser",
    define: { __WORD_POC__: "false", __USERSCRIPT__: "false" },
    naming: "settings-bridge.js",
    minify: false,
  });

  if (!bridgeResult.success) {
    console.error("Settings bridge build failed:", bridgeResult.logs);
    process.exit(1);
  }

  const worker = await Bun.build({ entrypoints: [resolve(__dirname, "../src/background/worker.ts")], outdir: resolve(__dirname, "../dist/background"), target: "browser", naming: "worker.js" });
  if (!worker.success) throw new Error(`Worker build failed: ${worker.logs}`);

  // Copy player.css
  copyFileSync(
    resolve(__dirname, "../src/content/player.css"),
    resolve(outDir, "player.css")
  );

  console.log("Content script and styles compiled successfully to dist/content/");
}

buildContentScript().catch((error) => {
  console.error("Content script build failed:", error);
  process.exit(1);
});
