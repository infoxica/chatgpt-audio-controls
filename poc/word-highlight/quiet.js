// Trim sustained near-silence at Whisper word boundaries. Short consonants
// can have very low energy, so keep a frame on each side of audible speech.
export function trimQuietEdges(samples, start, end, rate = 16000) {
  const frame = Math.round(rate * 0.02);
  const first = Math.max(0, Math.floor(start * rate));
  const last = Math.min(samples.length, Math.ceil(end * rate));
  let leading = last,
    trailing = first;
  for (let i = first; i < last; i += frame) {
    const stop = Math.min(i + frame, last);
    let power = 0;
    for (let k = i; k < stop; k++) power += samples[k] * samples[k];
    if (power > (stop - i) * 0.000001) {
      leading = Math.min(leading, i);
      trailing = stop;
    }
  }
  if (trailing <= leading) return null;
  return [
    leading - first > 4 * frame ? (leading - frame) / rate : start,
    last - trailing > 4 * frame ? (trailing + frame) / rate : last / rate,
  ];
}
