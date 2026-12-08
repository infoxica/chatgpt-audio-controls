# Offline word highlighting

This desktop Chrome and Edge experiment follows spoken English in the original assistant reply. Enable **Word highlighting · English audio** in the POC popup or options. Start the reply using ChatGPT’s Read Aloud button, or let the existing autoplay setting start a newly completed reply. Playback begins immediately. Yellow highlighting becomes available as the local model finishes each part of the recording. Replay of the same session uses the completed timings. The popup also links to a **Try the offline demo** page with a playable fictional reading.

## Install the local build

1. Use a separate browser profile so only one copy of Audio Controls runs on the page.
2. On the browser’s extensions page, enable developer mode and choose **Load unpacked**. Select `build/word-highlight-extension` from this checkout, or extract `build/word-highlight-poc.zip` and select the folder containing `manifest.json`.
3. Open **ChatGPT Audio Controls · Offline word POC**. Try the demo, then enable word highlighting and reload a ChatGPT tab. Use an English assistant reply. The setting starts off. The existing estimated-sentence setting is independent. Word mode takes priority when both are enabled.

## Rebuild

From the repository root, using Bun and the repository’s usual Node toolchain:

```powershell
bun install --frozen-lockfile
bun install --cwd poc/word-highlight --frozen-lockfile --ignore-scripts
bun run build:poc:word-highlight
```

The first build needs package-registry access and the assets listed in `model.lock.json`. Subsequent builds can use the verified local `build/word-model` cache. The build checks every downloaded file against the pinned Git or LFS object, writes SHA-256 hashes for the model and bundled runtime to `asset-hashes.json`, and prints the installed and ZIP byte counts. Packaging uses Windows tar.exe or Unix zip. The ordinary extension and userscript build commands use their existing destinations.

## Audio handling

The existing playback session owns the retained audio promise. Both manual selection and autoplay provide an assistant message identity at session start. An unassociated recording continues playing with a status message. Processing waits for the already-retained bytes. Streaming responses can therefore begin highlighting much later than the local fixtures. No additional speech request is made.

The isolated script transfers up to 48 KiB of audio per acknowledged, numbered message. The service worker validates the originating top-level ChatGPT document, foreground tab, declared size, sequence and preference. Each accepted port gets an independent internal job ID. The offscreen document decodes at 16 kHz, mixes channels to mono and gives one worker 20-second windows with two seconds of surrounding context. The POC limits inputs to 64 MiB and decoded recordings to 15 minutes. The worker uses packaged single-threaded WASM and local model assets. It releases the model after 30 idle seconds. Audio, recognized words and ranges live in memory. Only the opt-in is stored.

Alignment uses normalized word sequences and neighboring words to resolve repeats. The renderer paints CSS Highlight ranges over text nodes. Links remain links. Code blocks, controls, hidden text and ambiguous matches are skipped. Silence between intervals is unpainted. The media clock controls highlighting across pauses, speed changes and seeks. Stop clears the word and retains the current session’s completed map.

## Reproduce the measurements

Use the Playwright Chromium and FFmpeg binaries for the repository’s locked Playwright version. Set `PLAYWRIGHT_BROWSERS_PATH` if using a custom browser cache. The Chromium gate opens a new profile, loads the actual extension, disables networking and runs the packaged English clip twice. The integration harness supplies fictional HTML and speech locally at a simulated ChatGPT origin. Real Chrome and Edge installations can be selected through `POC_CHANNEL`.

```powershell
node --test poc/word-highlight/alignment.test.mjs
node poc/word-highlight/gate-test.mjs
node poc/word-highlight/player-test.mjs
powershell -NoProfile -File poc/word-highlight/make-fixtures.ps1

$env:POC_CHANNEL='chrome'
node poc/word-highlight/integration-test.mjs
$env:POC_LONG='1'
node poc/word-highlight/integration-test.mjs
Remove-Item Env:POC_LONG

$env:POC_CHANNEL='msedge'
node poc/word-highlight/integration-test.mjs
$env:POC_LONG='1'
node poc/word-highlight/integration-test.mjs
Remove-Item Env:POC_LONG
node poc/word-highlight/score.mjs
```

The longer fixture is generated locally using Windows speech synthesis. Set `POC_MEMORY=1` to capture the peak renderer working set immediately after analysis on Windows. For the short test, set one optional flag to `1` to exercise autoplay (`POC_AUTO`), missing model recovery (`POC_MISSING_MODEL`), two-tab and worker-restart behavior (`POC_ISOLATION`), or to save a 1920 × 1080 visual walkthrough (`POC_VIDEO`). Clear the flag before the next scenario. The interactive demo includes audio. Browser screen recordings are silent.

Scores are computed from the displayed source tokens and the recognized timestamps. The short fixture’s hand-marked onsets in `short-reference.tsv` were checked against its speech spectrogram. The longer fixture uses an independent edit-distance comparison against its generated transcript. Its word-boundary events serve as a transcript only. The benchmark records skipped and wrong matches independently. A coverage percentage measures sampled media time with a visible word divided by the entire clip duration, including silence.

The exact model and runtime notices accompany the package in `models/whisper/README.md` and `notices/`. The model is the pinned ONNX conversion of OpenAI Whisper tiny.en. Transformers.js is pinned at 3.8.1. Its matching ONNX Runtime Web build is 1.22.0-dev.20250409-89f8206ba4. The package includes the Transformers license, upstream Whisper license, and ONNX Runtime license and third-party notices. [Model revision](https://huggingface.co/onnx-community/whisper-tiny.en_timestamped/tree/aeaa13760958b03fac5062f457d317d3319c3168) · [Whisper license](https://github.com/openai/whisper/blob/v20250625/LICENSE)

See [local acceptance results](ACCEPTANCE.md) for timings, resource usage and the release decision.
