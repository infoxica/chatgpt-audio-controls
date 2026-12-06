// Align normalized words using unique runs of three, then unique words inside
// the gaps. Repeated words without a disambiguating neighbour stay unpainted.
export const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
export function align(source, spoken) {
  const result = new Map();
  function keys(tokens, start, end, n) {
    const map = new Map();
    for (let i = start; i + n <= end; i++) {
      const key = tokens.slice(i, i + n).join(" ");
      if (key) map.set(key, map.has(key) ? -1 : i);
    }
    return map;
  }
  function gap(a, b, c, d, n) {
    if (a >= b || c >= d) return;
    if (
      b - a === d - c &&
      source.slice(a, b).every((word, i) => word === spoken[c + i])
    ) {
      for (let i = 0; i < b - a; i++) result.set(c + i, a + i);
      return;
    }
    if (n === 0) return;
    const left = keys(source, a, b, n),
      right = keys(spoken, c, d, n);
    let i = a,
      j = c;
    for (const [key, x] of left) {
      const y = right.get(key);
      if (x < i || y === undefined || y < j) continue;
      gap(i, x, j, y, n - 1);
      for (let k = 0; k < n; k++) result.set(y + k, x + k);
      i = x + n;
      j = y + n;
    }
    gap(i, b, j, d, n - 1);
  }
  gap(0, source.length, 0, spoken.length, 3);
  return result;
}
export function indexText(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const tokens = [];
  while (walker.nextNode()) {
    const node = walker.currentNode,
      el = node.parentElement;
    if (
      !el ||
      el.closest(
        'button,pre,code,script,style,[hidden],[aria-hidden="true"]',
      ) ||
      !el.getClientRects().length ||
      getComputedStyle(el).visibility === "hidden"
    )
      continue;
    for (const match of node.data.matchAll(
      /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu,
    )) {
      tokens.push({
        word: normalize(match[0]),
        node,
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }
  return tokens;
}
