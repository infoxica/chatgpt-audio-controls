type Sentence = { start: number; end: number };
function segment(text: string, locale: string): Sentence[] {
  const Segmenter = (Intl as any).Segmenter;
  if (!Segmenter) return [];
  try {
    return Array.from(new Segmenter(locale, { granularity: 'sentence' }).segment(text), (s: any) => ({ start: s.index, end: s.index + s.segment.length }));
  } catch { return []; }
}
function atTime(text: string, sentences: Sentence[], time: number, duration: number): Sentence | null {
  if (!text.trim() || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(time) || time < 0 || time >= duration) return null;
  const index = Math.min(text.length - 1, Math.floor(time / duration * text.length));
  return sentences.find(s => index >= s.start && index < s.end) || null;
}
export function estimatedSentence(text: string, time: number, duration: number, locale: string): Sentence | null {
  return atTime(text, segment(text, locale), time, duration);
}
export class EstimatedHighlight {
  private root: HTMLElement | null = null;
  private text = '';
  private nodes: { node: Text; start: number; end: number }[] = [];
  private sentences: Sentence[] = [];
  private locale = '';
  private failed = false;
  clear(): void {
    try { if (typeof CSS !== 'undefined') (CSS as any).highlights?.delete('cgpt-audio-estimate'); } catch {}
    this.root = null; this.nodes = []; this.text = ''; this.sentences = []; this.failed = false;
  }
  update(root: HTMLElement | null, time: number, duration: number, locale: string, enabled: boolean): void {
    if (!enabled || !root?.isConnected) { this.clear(); return; }
    if (this.failed) return;
    // An optional visual experiment must never throw into a native play hook or
    // playback event. Unsupported APIs disable only the visual effect.
    try { this.render(root, time, duration, locale); } catch { this.clear(); this.failed = true; }
  }
  private render(root: HTMLElement, time: number, duration: number, locale: string): void {
    const highlights = typeof CSS !== 'undefined' && (CSS as any).highlights, Highlight = (window as any).Highlight;
    if (!highlights || !Highlight || !Number.isFinite(duration) || duration <= 0) { this.clear(); return; }
    const content = root.querySelector<HTMLElement>('.markdown') || root;
    if (this.root !== content || content.textContent !== this.text || this.locale !== locale || this.nodes.some(n => !content.contains(n.node) || n.node.length !== n.end - n.start)) {
      this.clear(); this.root = content;
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const start = this.text.length; this.text += node.textContent || '';
        this.nodes.push({ node: node as Text, start, end: this.text.length });
      }
      this.locale = locale;
      this.sentences = segment(this.text, locale);
    }
    const sentence = atTime(this.text, this.sentences, time, duration);
    highlights.delete('cgpt-audio-estimate');
    if (!sentence) return;
    const first = this.nodes.find(n => n.end > sentence.start), last = this.nodes.find(n => n.end >= sentence.end);
    if (!first || !last) return;
    const range = document.createRange();
    range.setStart(first.node, sentence.start - first.start); range.setEnd(last.node, sentence.end - last.start);
    highlights.set('cgpt-audio-estimate', new Highlight(range));
  }
}
