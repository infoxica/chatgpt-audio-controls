import { env, pipeline } from "./runtime/transformers.min.js";
const loadedFiles = new Set();
const localFetch = self.fetch.bind(self);
self.fetch = (input, options) => {
  const url = new URL(
    input instanceof Request ? input.url : input,
    self.location.href,
  );
  if (url.origin !== self.location.origin)
    throw Error("Only packaged assets are permitted");
  loadedFiles.add(url.pathname);
  return localFetch(input, options);
};
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.useBrowserCache = false;
env.localModelPath = new URL("./models/", import.meta.url).href;
env.backends.onnx.wasm.wasmPaths = new URL("./runtime/", import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.proxy = false;
let model;
onmessage = async ({ data }) => {
  try {
    const started = performance.now();
    model ??= await pipeline("automatic-speech-recognition", "whisper", {
      device: "wasm",
      dtype: "q8",
      local_files_only: true,
    });
    const loaded = performance.now();
    const result = await model(data.pcm, {
      return_timestamps: "word",
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    postMessage({
      words: result.chunks,
      loadMs: loaded - started,
      inferenceMs: performance.now() - loaded,
      files: [...loadedFiles],
    });
  } catch (e) {
    postMessage({ error: String(e) });
  }
};
