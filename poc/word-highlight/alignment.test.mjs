import { test } from "node:test";
import assert from "node:assert/strict";
import { align, normalize } from "./alignment.js";
import { trimQuietEdges } from "./quiet.js";
test("contractions, repetition, skipped markdown and a substitution", () => {
  const source = "We'll meet again then meet again by the gate"
    .split(" ")
    .map(normalize);
  const heard = "we’ll meet again later meet again by the gate"
    .split(" ")
    .map(normalize);
  const mapped = align(source, heard);
  for (const i of [0, 1, 2, 4, 5, 6, 7, 8]) assert.equal(mapped.get(i), i);
  assert.equal(mapped.has(3), false);
});
test("ambiguous repeated word stays unpainted", () =>
  assert.equal(align(["yes", "yes"], ["yes"]).size, 0));
test("quiet padding and empty intervals", () => {
  const pcm = new Float32Array(16000);
  pcm.fill(0.2, 3200, 9600);
  assert.equal(trimQuietEdges(pcm, 0, 0.1), null);
  assert.deepEqual(trimQuietEdges(pcm, 0, 1), [0.18, 0.62]);
});
