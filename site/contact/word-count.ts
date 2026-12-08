const words = new Intl.Segmenter("en", { granularity: "word" });

export function wordCount(text: string, limit = Infinity): number {
  let count = 0;
  for (const part of words.segment(text)) {
    if (part.isWordLike && ++count >= limit) break;
  }
  return count;
}
