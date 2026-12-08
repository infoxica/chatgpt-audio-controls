import { isPlayerPage } from '../shared/visibility';
import { getSettings } from '../shared/storage';
import { nextCopy } from '../shared/i18n/next';

type Target = { tab: number; document: string };
const key = 'cgpt-ra-dictation-targets';
type Targets = { last?: Target; recording?: Target };
let queue = Promise.resolve();
function serialize(work: () => Promise<void>) { queue = queue.then(work).catch(() => {}); }
export function installDictationRouting(): void {
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || sender.tab?.id === undefined || !sender.documentId ||
      (sender.documentLifecycle && sender.documentLifecycle !== 'active')) return;
    let eligible = false;
    try { const url = new URL(sender.url || ''); eligible = url.origin === 'https://chatgpt.com' && isPlayerPage(url); } catch {}
    if (!eligible || message?.type !== 'dictation-focus') return;
    const target = { tab: sender.tab.id, document: sender.documentId };
    serialize(async () => {
      try {
        const tab = await chrome.tabs.get(target.tab);
        const window = await chrome.windows.get(tab.windowId);
        if (tab.active && window.focused) {
          const saved: Targets = (await chrome.storage.session.get(key))[key] || {};
          if (saved.recording?.tab === target.tab && saved.recording.document !== target.document) {
            delete saved.recording;
          }
          await chrome.storage.session.set({ [key]: { ...saved, last: target } });
        }
        reply({ ok: true });
      } catch { reply({ ok: false }); }
    });
    return true;
  });
  chrome.commands?.onCommand?.addListener(command => {
    if (command !== 'toggle-dictation') return;
    // Ignore repeats while a native toggle is awaiting its acknowledgement.
    if (running) return;
    running = true;
    serialize(async () => {
      try {
        const settings = await getSettings();
        if (!settings.enableShortcuts) return;
        const saved: Targets = (await chrome.storage.session.get(key))[key] || {};
        let target = saved.recording || saved.last;
        if (!target) throw new Error('No target');
        const probe = async (t: Target) => {
          try {
            return await chrome.tabs.sendMessage(t.tab, { type: 'dictation-probe' }, { documentId: t.document });
          } catch (error) {
            // A missing listener can be temporary. Only forget the target when
            // Chromium explicitly reports that the document or tab is gone.
            if (/no (?:tab|document) with id/i.test(String(error))) {
              if (saved.recording?.document === t.document) delete saved.recording;
              if (saved.last?.document === t.document) delete saved.last;
              await chrome.storage.session.set({ [key]: saved });
            }
            throw error;
          }
        };
        const observed = await probe(target);
        if (!observed?.eligible) throw new Error('Unavailable');
        if (saved.recording && observed.state === 'idle') {
          delete saved.recording;
          await chrome.storage.session.set({ [key]: saved });
          if (saved.last && saved.last.tab !== target.tab) {
            target = saved.last;
            if (!(await probe(target))?.eligible) throw new Error('Unavailable');
          }
        }
        const tab = await chrome.tabs.get(target.tab);
        await chrome.windows.update(tab.windowId, { focused: true });
        await chrome.tabs.update(target.tab, { active: true });
        // The browser may start recording after the content script times out.
        // Persist affinity before dispatch, including across worker restarts.
        saved.recording = target;
        await chrome.storage.session.set({ [key]: saved });
        const result = await chrome.tabs.sendMessage(target.tab, { type: 'dictation-toggle' }, { documentId: target.document });
        if (result?.ok && result.state === 'idle') {
          delete saved.recording;
          await chrome.storage.session.set({ [key]: saved });
        }
        if (!result?.ok) throw new Error('Native transition unavailable');
        await chrome.action.setBadgeText({ text: '' });
        await chrome.action.setTitle({ title: chrome.runtime.getManifest().name });
      } catch {
        const settings = await getSettings();
        await chrome.action.setBadgeText({ text: '!' });
        await chrome.action.setTitle({ title: nextCopy(settings.language).dictationUnavailable });
      } finally { running = false; }
    });
  });
  chrome.tabs.onRemoved?.addListener(tab => serialize(async () => {
    const saved: Targets = (await chrome.storage.session.get(key))[key] || {};
    if (saved.last?.tab === tab) delete saved.last;
    if (saved.recording?.tab === tab) delete saved.recording;
    await chrome.storage.session.set({ [key]: saved });
  }));
}
let running = false;
