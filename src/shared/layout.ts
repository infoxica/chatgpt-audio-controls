export const LAYOUT_KEY = 'cgpt-ra-layout-v1';
export const PRESETS = ['composer', 'original', 'split-bottom', 'bottom-left', 'bottom-right', 'top-left', 'top-right', 'left', 'right', 'free'] as const;
export type LayoutPreset = typeof PRESETS[number];
export type LayoutProfile = { preset: LayoutPreset; seekFirst: boolean; position?: { x: number; y: number } };
export type LayoutPreferences = { version: 3; desktop: LayoutProfile; narrow: LayoutProfile };
export const defaultProfile = (_narrow = false): LayoutProfile => ({ preset: 'composer', seekFirst: true });
export const defaultLayout = (): LayoutPreferences => ({ version: 3, desktop: defaultProfile(), narrow: defaultProfile(true) });
export function isLayoutProfile(value: unknown): value is LayoutProfile {
  if (!value || typeof value !== 'object') return false;
  const p = value as LayoutProfile;
  return PRESETS.includes(p.preset) && typeof p.seekFirst === 'boolean' && (p.position === undefined || !!p.position && [p.position.x, p.position.y].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1));
}
export function isLayout(value: unknown): value is LayoutPreferences {
  const p = value as LayoutPreferences | undefined;
  return p?.version === 3 && isLayoutProfile(p.desktop) && isLayoutProfile(p.narrow) && p.narrow.preset === 'composer' && p.narrow.position === undefined;
}
export function migrateLayout(value: unknown): LayoutPreferences {
  if (isLayout(value)) return value;
  const v2 = value as LayoutPreferences | undefined;
  if ((v2 as any)?.version === 2 && isLayoutProfile(v2?.desktop) && v2?.desktop.preset !== 'free' && isLayoutProfile(v2?.narrow) && v2?.narrow.preset === 'composer') return { version: 3, desktop: v2.desktop, narrow: v2.narrow };
  const old = value as { version?: number; desktop?: { mode?: string; anchor?: string; arrangement?: string; seekFirst?: boolean }; narrow?: { seekFirst?: boolean } } | null;
  const next = defaultLayout();
  if (old?.version !== 1) return next;
  // Preserve the previous automatic placement when migrating a saved v1 profile.
  next.desktop.preset = 'original';
  const p = old.desktop;
  if (p && typeof p.seekFirst === 'boolean') {
    next.desktop.seekFirst = p.seekFirst;
    if (p.mode === 'docked' && ((p.arrangement === 'corner' && /^(top|bottom)-(left|right)$/.test(p.anchor || '')) || (p.arrangement === 'column' && ['left', 'right'].includes(p.anchor || '')))) next.desktop.preset = p.anchor as LayoutPreset;
  }
  if (typeof old.narrow?.seekFirst === 'boolean') next.narrow.seekFirst = old.narrow.seekFirst;
  return next;
}
export function layoutProfile(width: number): 'desktop' | 'narrow' { return width < 768 ? 'narrow' : 'desktop'; }
export async function readLayout(): Promise<LayoutPreferences> {
  let value: unknown;
  if (typeof chrome !== 'undefined' && chrome.storage?.local) value = (await chrome.storage.local.get(LAYOUT_KEY))[LAYOUT_KEY];
  else { try { value = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null'); } catch { value = null; } }
  return migrateLayout(value);
}
export async function writeLayout(value: LayoutPreferences): Promise<void> {
  if (!isLayout(value)) throw new Error('Invalid layout');
  if (typeof chrome !== 'undefined' && chrome.storage?.local) await chrome.storage.local.set({ [LAYOUT_KEY]: value });
  else localStorage.setItem(LAYOUT_KEY, JSON.stringify(value));
}
