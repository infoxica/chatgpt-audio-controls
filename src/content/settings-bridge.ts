import { dictationState, toggleDictation } from './dictation';
import { isPlayerPage } from '../shared/visibility';
import { ACCENT_CACHE_KEY, readAccentCache } from '../shared/accent';
import { isLayout, readLayout, writeLayout, LAYOUT_KEY } from '../shared/layout';
import { getSettings, saveSettings, getStoredSettings } from "../shared/storage";
import { VISIBILITY_COMMAND, isPlayerCommand } from "../shared/shortcuts";
import { DEFAULT_SETTINGS, SETTING_STORAGE_KEYS, STORAGE_KEYS } from "../shared/constants";
import { ExtensionSettings } from "../shared/types";
import { ENGAGEMENT_KEY, isEngagementAction } from '../shared/engagement';

const BRIDGE_SOURCE = "chatgpt-audio-controls-settings-bridge";
const REQUEST_TYPE = "CGPT_RA_SETTINGS_REQUEST";
const UPDATE_TYPE = "CGPT_RA_SETTINGS_UPDATE";
const THEME_UPDATE_TYPE = "CGPT_RA_THEME_UPDATE";
const CHATGPT_THEME_KEYS = new Set(["blue", "green", "purple", "orange", "pink", "yellow", "black"]);
const settingEntries = Object.entries(SETTING_STORAGE_KEYS) as [keyof ExtensionSettings, string][];
const settingStorageKeyNames = settingEntries.map(([, storageKey]) => storageKey);

// Reloading/updating an extension invalidates the old isolated world while its
// page listeners can still fire. Chrome may throw before returning a Promise.
let contextAlive = true;
function hasContext(): boolean {
  if (!contextAlive) return false;
  try { contextAlive = Boolean(chrome.runtime.id); } catch { contextAlive = false; }
  return contextAlive;
}
async function extensionCall<T>(operation: () => T | Promise<T>): Promise<T | undefined> {
  if (!hasContext()) return;
  try { return await operation(); } catch (error) {
    if (error instanceof Error && /extension context invalidated/i.test(error.message)) contextAlive = false;
    else hasContext();
  }
}
function trustedSender(sender: chrome.runtime.MessageSender): boolean {
  try { return hasContext() && sender.id === chrome.runtime.id; } catch { return false; }
}
function respondSafely(reply: (value: any) => void, value: unknown): void {
  try { reply(value); } catch { /* The document or message channel was replaced. */ }
}


function publish(settings: ExtensionSettings, shortcut = '', commands: Record<string, string> = {}): void {
  window.postMessage(
    {
      source: BRIDGE_SOURCE,
      type: UPDATE_TYPE,
      settings,
      shortcut,
      commands,
    },
    "*",
  );
}

async function readSettings(): Promise<void> {
  if (!hasContext()) return;
  try {
    const stored = await extensionCall(() => chrome.storage.sync.get([STORAGE_KEYS.SETTINGS, ...settingStorageKeyNames]));
    if (!stored) { if (hasContext()) publish(DEFAULT_SETTINGS); return; }
    const command = await extensionCall(() => chrome.runtime.sendMessage({ type: 'get-visibility-shortcut' }));
    if (hasContext()) publish(getStoredSettings(stored), typeof command?.shortcut === 'string' ? command.shortcut : '', command?.commands || {});
  } catch (_) {
    // Keep the page's last settings after reload; defaults would silently turn
    // off autoplay/highlighting or restore controls the user intentionally hid.
    if (hasContext()) publish(DEFAULT_SETTINGS);
  }
}

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source === window && event.data?.source === 'chatgpt-audio-controls-engagement' && event.data.type === 'request' && typeof event.data.id === 'string' && event.data.id.length <= 64 && isEngagementAction(event.data.action)) {
    const { id, action } = event.data;
    const result = (reply: any) => window.postMessage({ source: 'chatgpt-audio-controls-engagement', type: 'result', id, ...reply }, '*');
    if (action.type === 'claim' && document.visibilityState !== 'visible') result({ ok: false });
    else void extensionCall(() => chrome.runtime.sendMessage({ type: 'engagement', action })).then(reply => result(reply || { ok: false }));
  }
  if (event.source === window && event.data?.source === BRIDGE_SOURCE) {
    if (event.data.type === 'CGPT_RA_LAYOUT_REQUEST') void publishLayout();
    if (event.data.type === 'CGPT_RA_LAYOUT_SAVE' && typeof event.data.id === 'string' && event.data.id.length < 100) {
      const { id, layout } = event.data;
      void (async () => {
        let ok = false;
        try { if (hasContext() && isLayout(layout)) { await writeLayout(layout); ok = true; await publishLayout(); } } catch {}
        window.postMessage({ source: BRIDGE_SOURCE, type: 'CGPT_RA_LAYOUT_SAVED', id, ok }, '*');
      })();
    }
    if (event.data.type === 'CGPT_RA_OPEN_SETTINGS') void extensionCall(() => chrome.runtime.sendMessage({ type: 'open-settings' }));
    if (event.data.type === 'CGPT_RA_OPEN_TOUR') void extensionCall(() => chrome.runtime.sendMessage({ type: 'open-tour' }));
  }
  if (
    event.source === window &&
    event.data?.source === BRIDGE_SOURCE &&
    event.data?.type === REQUEST_TYPE
  ) {
    void readSettings();
  }

  if (
    event.source === window &&
    event.data?.source === BRIDGE_SOURCE &&
    event.data?.type === THEME_UPDATE_TYPE &&
    event.data?.theme &&
    CHATGPT_THEME_KEYS.has(event.data.theme.chatTheme) &&
    typeof event.data.theme.isDark === "boolean" &&
    typeof event.data.theme.updatedAt === "number"
  ) {
    const theme = readAccentCache(event.data.theme);
    if (theme) void extensionCall(() => chrome.storage.local.set({ [ACCENT_CACHE_KEY]: theme }));
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[ENGAGEMENT_KEY]) window.postMessage({ source: 'chatgpt-audio-controls-engagement', type: 'changed' }, '*');
  if (areaName === 'local' && changes[LAYOUT_KEY]) void publishLayout();
  if (areaName !== "sync") return;

  if (
    !changes[STORAGE_KEYS.SETTINGS] &&
    !settingStorageKeyNames.some((storageKey) => changes[storageKey])
  ) return;

  void readSettings();
});

void readSettings();
window.addEventListener('focus', () => { void readSettings(); });

// Only the extension service worker can request a persistent visibility change.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!trustedSender(sender) || !isPlayerCommand(message?.type)) return;
  void getSettings().then(async settings => {
    if (!hasContext()) return;
    if (settings.enableShortcuts) {
      if (message.type === VISIBILITY_COMMAND) await saveSettings({ floatingUiHidden: !settings.floatingUiHidden });
      else window.postMessage({ source: BRIDGE_SOURCE, type: 'CGPT_RA_COMMAND', command: message.type }, '*');
    }
    respondSafely(reply, { ok: true });
  }).catch(() => respondSafely(reply, { ok: false }));
  return true;
});

async function publishLayout(): Promise<void> {
  if (!hasContext()) return;
  try { const layout = await readLayout(); if (hasContext()) window.postMessage({ source: BRIDGE_SOURCE, type: 'CGPT_RA_LAYOUT_UPDATE', layout }, '*'); } catch {}
}

const notifyFocus = () => {
  if (document.hasFocus() && !document.hidden && isPlayerPage(location)) void extensionCall(() => chrome.runtime.sendMessage({type:'dictation-focus'}));
};
window.addEventListener('focus', notifyFocus);
document.addEventListener('visibilitychange', notifyFocus);
document.addEventListener('pointerdown', notifyFocus, { passive: true });
notifyFocus();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!trustedSender(sender)) return;
  if (message?.type === 'dictation-probe') { const state = dictationState(); respondSafely(reply,{eligible:isPlayerPage(location) && state !== 'unavailable',state}); return; }
  if (message?.type !== 'dictation-toggle') return;
  void getSettings().then(async settings => {
    if (!hasContext() || !settings.enableShortcuts) return respondSafely(reply,{ok:false});
    for(let i=0;i<10 && !document.hasFocus();i++) await new Promise(r=>setTimeout(r,50));
    if (!hasContext()) return respondSafely(reply,{ok:false});
    const result = await toggleDictation();
    if(!result.ok) window.postMessage({source:BRIDGE_SOURCE,type:'CGPT_RA_DICTATION_ERROR'},'*');
    respondSafely(reply,result);
  }).catch(()=>respondSafely(reply,{ok:false}));
  return true;
});
