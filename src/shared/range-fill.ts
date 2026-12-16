export function rangeFill(value: number, min: number, max: number): string {
  const fraction = max > min ? (value - min) / (max - min) : 0;
  return Math.max(0, Math.min(100, Number.isFinite(fraction) ? fraction * 100 : 0)) + '%';
}
