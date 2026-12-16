import { DEFAULT_SETTINGS, SETTING_STORAGE_KEYS, STORAGE_KEYS } from "./constants";
import { ExtensionSettings } from "./types";

const settingEntries = Object.entries(SETTING_STORAGE_KEYS) as [keyof ExtensionSettings, string][];
const settingStorageKeyNames = settingEntries.map(([, storageKey]) => storageKey);

export function getStoredSettings(data: Record<string, unknown>): ExtensionSettings {
  const legacySettings = data[STORAGE_KEYS.SETTINGS];
  const flatSettings = Object.fromEntries(
    settingEntries
      .filter(([, storageKey]) => data[storageKey] !== undefined)
      .map(([settingName, storageKey]) => [settingName, data[storageKey]]),
  );

  const result = {
    ...DEFAULT_SETTINGS,
    ...Object.fromEntries(Object.entries(legacySettings && typeof legacySettings === "object" ? legacySettings : {}).filter(([key]) => Object.hasOwn(DEFAULT_SETTINGS, key))),
    ...flatSettings,
  } as ExtensionSettings;
  result.autoReadResponses = result.autoReadResponses === true;
  result.firstPlayReply = result.firstPlayReply === 'in-view' ? 'in-view' : 'latest';
  return result;
}

export async function getSettings(): Promise<ExtensionSettings> {
  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    try {
      const data = await chrome.storage.sync.get([STORAGE_KEYS.SETTINGS, ...settingStorageKeyNames]);
      return getStoredSettings(data);
    } catch (_) {}
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (raw) {
      return getStoredSettings({ [STORAGE_KEYS.SETTINGS]: JSON.parse(raw) });
    }
  } catch (_) {}

  return DEFAULT_SETTINGS;
}

export async function saveSettings(settings: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  if (settings.firstPlayReply !== undefined && !['latest', 'in-view'].includes(settings.firstPlayReply)) throw new Error('Invalid first Play reply');
  if (settings.autoReadResponses !== undefined && typeof settings.autoReadResponses !== 'boolean') throw new Error('Invalid autoplay preference');
  const current = await getSettings();
  const updated = { ...current, ...settings };

  if (typeof chrome !== "undefined" && chrome.storage?.sync) {
    const updates = Object.fromEntries(
      (Object.keys(settings) as (keyof ExtensionSettings)[]).map((settingName) => [
        SETTING_STORAGE_KEYS[settingName],
        settings[settingName],
      ]),
    );
    await chrome.storage.sync.set(updates);
  } else {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updated));
  }

  // Preserve the standalone userscript fallback values. Extension pages use
  // chrome.storage.sync, whose failure is deliberately propagated above.
  if (settings.defaultSpeed !== undefined) {
    localStorage.setItem(STORAGE_KEYS.SPEED, String(settings.defaultSpeed));
  }
  if (settings.defaultVolume !== undefined) {
    localStorage.setItem(STORAGE_KEYS.VOLUME, String(settings.defaultVolume));
  }

  return updated;
}

export function subscribeSettings(listener: (settings: ExtensionSettings) => void): () => void {
  if (typeof chrome === "undefined" || !chrome.storage?.onChanged) return () => {};
  const change = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === "sync" && (changes[STORAGE_KEYS.SETTINGS] || settingStorageKeyNames.some(key => changes[key]))) {
      void getSettings().then(listener);
    }
  };
  chrome.storage.onChanged.addListener(change);
  return () => chrome.storage.onChanged.removeListener(change);
}
