import { createHash } from "node:crypto";
import {execFileSync} from 'node:child_process';
import {readdir,stat,rename} from 'node:fs/promises';
import { mkdir, readFile, writeFile, copyFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../.."),
  out = resolve(root, "build/word-highlight-extension");
const lock = JSON.parse(
  await readFile(resolve(here, "model.lock.json"), "utf8"),
);
await mkdir(out, { recursive: true });
// Build UI into the POC output even when the ordinary dist/ folder is absent.
const vite = await import("vite");
const { config } = await vite.loadConfigFromFile(
  { command: "build", mode: "production" },
  resolve(root, "vite.config.ts"),
  root,
);
await vite.build({
  ...config,
  configFile: false,
  root,
  plugins: config.plugins.filter((p) => p.name !== "copy-manifest-and-assets"),
  build: { ...config.build, outDir: out, emptyOutDir: true },
});
const assets = {};
async function asset(path, bytes) {
  await mkdir(dirname(resolve(out, path)), { recursive: true });
  await writeFile(resolve(out, path), bytes);
  assets[path] = createHash("sha256").update(bytes).digest("hex");
}
for (const f of lock.files) {
  const cache = resolve(root, "build/word-model", f.path);
  let bytes;
  try {
    bytes = await readFile(cache);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    const res = await fetch(
      "https://huggingface.co/" +
        lock.repo +
        "/resolve/" +
        lock.revision +
        "/" +
        f.path,
    );
    if (!res.ok) throw Error("Cannot download " + f.path);
    bytes = Buffer.from(await res.arrayBuffer());
  }
  const h = createHash(f.algorithm === "git-sha1" ? "sha1" : "sha256");
  if (f.algorithm === "git-sha1") h.update("blob " + bytes.length + "\0");
  if (bytes.length !== f.size || h.update(bytes).digest("hex") !== f.hash)
    throw Error("Model integrity: " + f.path);
  await mkdir(dirname(cache), { recursive: true });
  await writeFile(cache, bytes);
  await asset("models/whisper/" + f.path, bytes);
}
const deps = resolve(here, "node_modules/@huggingface/transformers");
const runtimeVersion=JSON.parse(await readFile(resolve(here,"node_modules/onnxruntime-web/package.json"),"utf8")).version;
if(runtimeVersion!=="1.22.0-dev.20250409-89f8206ba4")throw Error("Install the POC's locked ONNX Runtime before building");
for (const file of [
  "transformers.min.js",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
]) {
  await asset("runtime/" + file, await readFile(resolve(deps, "dist", file)));
}
await asset(
  "notices/Transformers-LICENSE",
  await readFile(resolve(deps, "LICENSE")),
);
for (const file of [
  "Whisper-LICENSE.txt",
  "ORT-LICENSE.txt",
  "ORT-ThirdPartyNotices.txt",
])
  await asset("notices/" + file, await readFile(resolve(here, file)));
for (const name of [
  "background.js",
  "broker.js",
  "bridge.js",
  "jobs.js",
  "quiet.js",
  "player.js",
  "alignment.js",
  "demo.html",
  "demo.js",
  "setting.js",
  "offscreen.html",
  "offscreen.js",
  "inference.js",
  "focus.wav",
  "gate.html",
  "gate.js",
])
  await copyFile(resolve(here, name), resolve(out, name));
const manifest = JSON.parse(
  await readFile(resolve(out, "manifest.json"), "utf8"),
);
manifest.name = "ChatGPT Audio Controls · Offline word POC";
manifest.permissions.push("offscreen");
manifest.content_scripts[0].js.push("bridge.js");
manifest.background = { service_worker: "background.js", type: "module" };
manifest.content_security_policy = {
  extension_pages:
    "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; object-src 'self'; connect-src 'self'",
};
for (const entry of [
  "src/content/content.ts",
  "src/content/settings-bridge.ts",
  "src/background/worker.ts",
]) {
  const result = await Bun.build({
    entrypoints: [resolve(root, entry)],
    outdir: resolve(out, dirname(entry).slice(4)),
    target: "browser",
    format: entry.includes("background") ? "esm" : "iife",
    define: {
      __USERSCRIPT__: "false",
      __WORD_POC__: "true",
      __PLAYER_CSS__: JSON.stringify(
        await readFile(resolve(root, "src/content/player.css"), "utf8"),
      ),
    },
  });
  if (!result.success) throw Error(String(result.logs));
}
const css = await readFile(resolve(root, "src/content/player.css"), "utf8");
await writeFile(
  resolve(out, "content/player.css"),
  css + "\n::highlight(cgpt-word-poc){background:#ffdc69;color:#201900}",
);
for (const ui of ["popup", "options"]) {
  const file = resolve(out, "src", ui, "index.html");
  const html = await readFile(file, "utf8");
  await writeFile(
    file,
    html.replace(
      '<div id="root">',
      '<div style="padding:12px;display:flex;flex-wrap:wrap;align-items:center;gap:12px"><label><input type="checkbox" id="word-poc-enabled"> Word highlighting · English audio</label><a href="/demo.html" target="_blank" rel="noopener">Try the offline demo</a></div><script type="module" src="/setting.js"></script><div id="root">',
    ),
  );
}
await writeFile(
  resolve(out, "manifest.json"),
  JSON.stringify(manifest, null, 2),
);
await writeFile(
  resolve(out, "asset-hashes.json"),
  JSON.stringify(assets, null, 2),
);
const archive=resolve(root,'build/word-highlight-poc.zip');
const temporary=resolve(root,'build/word-highlight-'+process.pid+'.zip');
if(process.platform==='win32')execFileSync('tar.exe',['-a','-cf',temporary,'.'],{cwd:out});
else execFileSync('zip',['-q','-r',temporary,'.'],{cwd:out});
await rename(temporary,archive);
let installed=0;
for(const name of await readdir(out,{recursive:true})){
 const metadata=await stat(resolve(out,name));if(metadata.isFile())installed+=metadata.size;
}
console.log(out,installed,'bytes unpacked');
console.log(archive,(await stat(archive)).size,'bytes compressed');
