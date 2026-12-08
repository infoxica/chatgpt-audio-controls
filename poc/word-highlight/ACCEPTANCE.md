# Offline word highlighting acceptance

**Local POC, November 25, 2026.** Keep the experiment separate from the public package. Word timing and replay worked on the fictional fixtures. Short replies could finish before the first word was ready. A signed-in ChatGPT session with real streaming retention and measurements on other hardware remain open.

## Measured playback

Windows desktop with an AMD Ryzen AI 9 HX 370, single-threaded WASM, headless Google Chrome 157.0.8103.79 and Microsoft Edge 157.0.4341.60. Each test used a new browser profile. Both browsers loaded the unpacked MV3 extension. The harness fulfilled the mock chat page locally and blocked external traffic. Timings are measured from the Read Aloud action. The long runs exercised both browsers on the same machine concurrently. These are individual observed runs, not latency guarantees.

| Browser | Audio | Retained bytes | First visible word | Complete map | First-listen coverage | Replay coverage |
|---|---:|---:|---:|---:|---:|---:|
| Chrome | 6.99 s | 0.06 s | Finished before ready | 7.95 s | 0% | 62% |
| Edge | 6.99 s | 0.11 s | Finished before ready | 8.89 s | 0% | 63% |
| Chrome | 129.13 s | 0.63 s | 11.43 s | 33.36 s | 65% | 71% |
| Edge | 129.13 s | 0.67 s | 12.74 s | 37.77 s | 64% | 71% |

Coverage includes intentional pauses and silence in its denominator. It measures time with a visible highlight at sampled frames. The integration test also performed seek and pause checks before starting its measured replay. Replay used the original map and could highlight the first word in all four cases. The fictional fixture supplies its complete audio immediately. A live stream that takes longer to retain will delay analysis by that amount.

| Alignment | Correct source words | Skipped | Wrong source indices | Median absolute onset error |
|---|---:|---:|---:|---:|
| Short reading, both browsers | 15 / 15 | 0 | 0 | 70 ms |
| Longer reading, both browsers | 339 / 343 | 4 | 0 | Unmeasured |

The short transcription contains repeated words, pauses, and a word inside a link. Its onset labels were marked against the fixture spectrogram. The long reading includes contractions and repeated phrases. Its reference transcript was scored independently using edit distance. A separate DOM test exercises inline code exclusions, missing and replaced text, and duplicate words. Accuracy on spontaneous speech, other voices, denser code, personal names, and markdown-heavy replies remains unmeasured.

## Offline engine and package

The fresh-profile Chromium gate decoded the packaged English clip with networking disabled, produced 15 ordered word intervals, and reused the model on a warm run. The final cold model load took 2.37 s, cold inference 3.50 s, and warm inference 2.83 s. Windows reported a peak renderer working set of 714,059,776 bytes (681 MiB rounded). Separate runs on the 129-second fixture measured 786 MiB in Chrome and 784 MiB in Edge. Each figure is the largest renderer working-set peak in its dedicated test browser and includes browser/runtime overhead. The offscreen document closed after its idle timeout.

The worker fetched only the packaged tokenizer, tokenizer configuration, model configuration, processor configuration, generation configuration, two quantized ONNX graphs, and the WASM binary. The imported JS runtime and module loader are packaged alongside the binary. No model or runtime assets are web-accessible.

- Quantized model graphs combined: 40,826,993 bytes.
- Unpacked extension: 71,230,694 bytes.
- Compressed extension ZIP: 32,511,479 bytes.
- ZIP SHA-256 for this build: `dfd266eecc885f6efe76ed855d632293bd349f377ed6834c3542c9bef0980a0b`. A rebuild can produce another archive hash because archive entries carry filesystem timestamps.

## Regression checks

- Manual and automatic Read Aloud selected the associated fictional reply. Missing association produced a status and left playback available. Native audio advanced before analysis completed.
- Checked forward/backward seek, paused-word display, speed changes, Stop, replay from zero, and a byte-for-byte retained download. A missing encoder and an invalid audio payload did not interrupt native playback or trigger a remote retry.
- Checked two-tab replacement, SPA navigation, replaced DOM nodes, old session batches, disabling, and an actual service-worker stop/restart. A new request completed after restart.
- Verified the interactive offline demo, separate popup setting, cold and warm inference, type checking, ordinary extension/userscript builds, exact userscript parity, playback recovery regressions, and absence of the inference engine and offscreen permission in the ordinary build.

Raw measurements are generated in `build/word-gate-chromium.json`, `build/word-highlight-measurements.json` and the per-browser `build/word-demo-*` folders. The build and test commands are in [README.md](README.md).
