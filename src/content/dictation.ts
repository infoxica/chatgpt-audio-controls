import { isPlayerPage } from '../shared/visibility';

export type DictationState = 'idle' | 'recording' | 'busy' | 'unavailable';
const visible = (el: HTMLElement) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
export function dictationControl(): HTMLButtonElement | null {
  if (!isPlayerPage(location) || Array.from(document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"][aria-modal="true"]')).some(visible)) return null;
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-dictation-button]'))
    .filter(el => visible(el) && !el.closest('article, [data-message-author-role], [id^="cgpt-ra"]'));
  return buttons.length === 1 ? buttons[0] : null;
}
export function dictationState(): DictationState {
  const button = dictationControl();
  if (!button) return 'unavailable';
  if (button.disabled || button.getAttribute('aria-busy') === 'true') return 'busy';
  const state = button.dataset.dictationButton;
  return state === 'idle' ? 'idle' : state === 'recording' ? 'recording' : 'busy';
}
let busy = false;
export async function toggleDictation(): Promise<{ ok: boolean; state: DictationState }> {
  if (busy || document.hidden || !document.hasFocus()) return { ok: false, state: dictationState() };
  const before = dictationState(), button = dictationControl();
  if (!button || !['idle', 'recording'].includes(before)) return { ok: false, state: before };
  busy = true;
  try {
    button.click();
    // Acknowledge an observed native transition, never the click alone.
    for (let i = 0; i < 40; i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
      const state = dictationState();
      if (state === (before === 'idle' ? 'recording' : 'idle')) return { ok: true, state };
      if (state === 'unavailable') break;
    }
    return { ok: false, state: dictationState() };
  } finally { busy = false; }
}
