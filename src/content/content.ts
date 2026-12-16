import { rangeFill } from '../shared/range-fill';
import { ResponseLifecycle, canRead, firstPlayTarget, observeResponses, readControl, responseForReadButton, responseKey, type ResponseObservation } from './response-lifecycle';
declare const __WORD_POC__: boolean;
import { toggleDictation } from './dictation';
import { nextCopy } from '../shared/i18n/next';
import { literalColor } from '../shared/accent';
import { openStandaloneSettings } from './standalone-settings';
import { PlayerLayout } from './player-layout';
import { ReadyToast } from './ready-toast';
import { SupportPrompts } from './support-prompts';
import { featureCopy, commandLabels } from '../shared/i18n/features';
import { polishCopy } from '../shared/i18n/polish';
import { languageDirection, resolveLanguage } from '../shared/i18n/core';
import { COMMANDS, isPlayerCommand, matchesShortcut, PlayerCommand } from '../shared/shortcuts';
import { PlaybackSession } from "./playback-session";
import { StreamingAudioCapture, type SpeechRequest } from "./streaming-audio";
import { getReleaseCopy } from "../shared/i18n/release-copy";
import { floatingVisibility, isPlayerPage } from "../shared/visibility";
import { playbackAction, platformKeys } from "../shared/shortcuts";
import { getLucideSvg, setIcon } from "./icons";
import { SPEED_PRESETS, STORAGE_KEYS, DEFAULT_SETTINGS } from "../shared/constants";
import { ExtensionSettings } from "../shared/types";
import { getTranslations } from "../shared/i18n/core";
import { openStandaloneTour } from '../tour/tour';
import { tourCopy } from '../shared/i18n/tour';

declare const __USERSCRIPT__: boolean;
const standalone = typeof __USERSCRIPT__ !== 'undefined' && __USERSCRIPT__;
(function () {
  "use strict";

  const PAGE: any = typeof window !== "undefined" ? window : globalThis;

  const CONFIG = {
    tapSeekSeconds: 10,
    speeds: SPEED_PRESETS,
    defaultSpeed: 1,
    defaultVolume: 1,
    speedStorage: STORAGE_KEYS.SPEED,
    volumeStorage: STORAGE_KEYS.VOLUME,
    settingsStorage: STORAGE_KEYS.SETTINGS,
    debug: false,
  };

  const CHATGPT_THEME_KEYS = ["blue", "green", "purple", "orange", "pink", "yellow", "black"];

  let activeMedia: HTMLMediaElement | null = null;
  let settingsCache: ExtensionSettings | null = null;
  let commandBindings: Record<string, string> = {};
  window.addEventListener('message', event => {
    if(event.source === window && event.data?.source === 'chatgpt-audio-controls-settings-bridge' && event.data.type === 'CGPT_RA_DICTATION_ERROR') showStatus(nextCopy(settingsCache?.language).dictationUnavailable,true);
  });
  let playerLayout: PlayerLayout | null = null;
  const readyToast = new ReadyToast();
  if (standalone) { try { settingsCache = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || '{}') }; } catch { settingsCache = { ...DEFAULT_SETTINGS }; } }
  let sessionSpeed: number | null = null;
  let sessionVolume: number | null = null;
  const mediaListenersInstalled = new WeakSet<HTMLMediaElement>();
  let userForcedExpand = false;
  let userForcedCollapsed = false;

  let leftRail: HTMLElement | null = null;
  let rightRail: HTMLElement | null = null;
  let floatingToggle: HTMLButtonElement | null = null;
  let seekSlider: HTMLInputElement | null = null;
  let currentLabel: HTMLElement | null = null;
  let durationLabel: HTMLElement | null = null;
  let playButton: HTMLButtonElement | null = null;
  let speedButton: HTMLElement | null = null;
  let speedMenu: HTMLElement | null = null;
  let volumeWrap: HTMLElement | null = null;
  let volumeSlider: HTMLInputElement | null = null;
  let volumeLabel: HTMLElement | null = null;
  let downloadButton: HTMLElement | null = null;

  let sliderDragging = false;
  let retryIntent = 0;
  let restartingReadControl = false;
  const retryKey = 'cgpt-ra-reload-read';
  type ReloadRead = {path: string; turn: string; message: string; expires: number};
  let reloadRead: ReloadRead | null = null;
  let freshSpeech: { message: string; confirmed: boolean; since: number; expires: number } | null = null;
  function matchesFreshSpeech(url: URL, message: string) {
    return url.origin === location.origin && url.pathname === '/backend-api/synthesize' &&
      url.searchParams.get('message_id') === message &&
      url.searchParams.get('conversation_id') === location.pathname.split('/').filter(Boolean).at(-1);
  }
  try {
    const value = sessionStorage.getItem(retryKey);
    if (value) {
      sessionStorage.removeItem(retryKey);
      const item = JSON.parse(value);
      if (performance.getEntriesByType('navigation').some(entry => (entry as PerformanceNavigationTiming).type === 'reload') &&
          item?.path === location.pathname && typeof item.turn === 'string' && typeof item.message === 'string' &&
          item.expires > Date.now() && item.expires <= Date.now() + 60000) reloadRead = item;
    }
  } catch { /* Normal playback is independent of tab storage. */ }
  const responseLifecycle = new ResponseLifecycle(() => {
    if (getSavedSettings().floatingUiHidden !== true) { userForcedCollapsed = false; userForcedExpand = true; scheduleLayoutSync(); }
  }, () => { userForcedExpand = false; userForcedCollapsed = true; scheduleLayoutSync(); });
  const wordExperiment = typeof __WORD_POC__ !== 'undefined' && __WORD_POC__;
  let wordResponse: HTMLElement | null = null;
  let wordIntent: { response: HTMLElement | null; until: number } | null = null;
  const wordPlayer = typeof __WORD_POC__ !== 'undefined' && __WORD_POC__
    ? (require('../../poc/word-highlight/player.js') as typeof import('../../poc/word-highlight/player.js')).createWordPlayer(
        () => ({session:playback.sessionId, root:wordResponse, media:playback.media, time:playback.time,
          stop:playback.isStopped, ended:!!playback.media?.ended, paused:playback.paused, blob:()=>playback.blob()}),
        message => showStatus(message), scheduleHighlight)
    : null;
  let highlightFrame: number | null = null;
  function scheduleHighlight(): void {
    if (highlightFrame !== null) return;
    highlightFrame = requestAnimationFrame(() => {
      highlightFrame = null;
      wordPlayer?.update();
    });
  }
  window.addEventListener('blur', () => responseLifecycle.interrupted());
  document.addEventListener('visibilitychange', () => { if (document.hidden) responseLifecycle.interrupted(); });
  let responseRows: ResponseObservation[] = [];
  let pendingRefresh = 0;
  function idlePlayTarget(rows: ResponseObservation[]) {
    if (!rows.length || document.hidden || !pageAllowsPlayer() || responseLifecycle.startDeadline > performance.now()) return null;
    if (getSavedSettings().firstPlayReply !== 'in-view') return firstPlayTarget(rows, null);
    return firstPlayTarget(rows, replyViewport(rows));
  }
  function replyViewport(rows: ResponseObservation[]) {
    const view = window.visualViewport;
    const top = view?.offsetTop ?? 0, bottom = top + (view?.height ?? innerHeight);
    const composer = getComposer()?.getBoundingClientRect();
    const bounds = {top, bottom: composer && composer.bottom > top ? Math.min(bottom, composer.top) : bottom};
    // ChatGPT can scroll the transcript inside a pane beneath its own header.
    for (let pane = rows[0].element.parentElement; pane && pane !== document.body; pane = pane.parentElement) {
      if (pane.scrollHeight <= pane.clientHeight || !/^(auto|scroll)$/.test(getComputedStyle(pane).overflowY)) continue;
      if (!pane.contains(rows[rows.length - 1].element)) continue;
      const rect = pane.getBoundingClientRect();
      bounds.top = Math.max(bounds.top, rect.top + pane.clientTop);
      bounds.bottom = Math.min(bounds.bottom, rect.top + pane.clientTop + pane.clientHeight);
    }
    return bounds;
  }
  function refreshIdlePlay() {
    if (!playButton || activeMedia) return responseLifecycle.messageId;
    const target = idlePlayTarget(responseRows);
    const disabled = !target;
    if (playButton.disabled !== disabled) playButton.disabled = disabled;
    const label = getI18n().content.tooltips.readAloud;
    if (playButton.title !== label) playButton.title = label;
    if (playButton.getAttribute('aria-label') !== label) playButton.setAttribute('aria-label', label);
    clearTimeout(pendingRefresh);
    const delay = responseLifecycle.startDeadline - performance.now();
    playButton.setAttribute('aria-busy', String(delay > 0));
    if (delay > 0) pendingRefresh = window.setTimeout(syncResponses, delay + 1);
    return responseKey(target?.element ?? null);
  }
  type ReplySwitch = {
    origin: string | null; request: SpeechRequest; session: number; path: string;
    timer: number; candidate?: AbortController; requireIdentity: boolean;
  };
  let switchAttempt: ReplySwitch | null = null;
  let cancelledSwitchSession: number | null = null;
  let dispatchingSpeech: SpeechRequest | null = null;
  const speechBlobs = new WeakMap<Blob, SpeechRequest>();
  const speechSources = new Map<string, SpeechRequest>();
  const cancelledRequests = new Set<SpeechRequest>();
  function speechRequest(source: string) {
    if (!source.includes('/backend-api/synthesize')) return dispatchingSpeech;
    const url = URL.parse(source, location.href);
    const message = url?.origin === location.origin && url.pathname === '/backend-api/synthesize' && url.searchParams.get('message_id');
    if (!message) return dispatchingSpeech;
    if (switchAttempt?.request.message === message) return switchAttempt.request;
    return Array.from(cancelledRequests).find(request => request.message === message) ?? {message, cancelled:false};
  }
  let replyButtons: HTMLButtonElement[] = [];
  function clearSwitch(outcome: 'restore' | 'commit' | 'cancel' = 'cancel') {
    const attempt = switchAttempt;
    if (!attempt) return;
    switchAttempt = null;
    clearTimeout(attempt.timer);
    if (outcome !== 'commit') {
      const request = attempt.request;
      request.cancelled = true;
      if (!attempt.candidate) {
        cancelledRequests.add(request);
        window.setTimeout(() => cancelledRequests.delete(request), 30000);
      }
    }
    if (outcome === 'restore' && location.pathname === attempt.path && playback.sessionId === attempt.session) {
      cancelledSwitchSession = attempt.session;
      responseLifecycle.restoreAssociation(attempt.origin);
    }
    attempt.candidate?.abort();
  }
  function failSwitch(attempt: ReplySwitch) {
    if (switchAttempt !== attempt) return;
    clearSwitch('restore');
    if (location.pathname !== attempt.path) return;
    showStatus(recoveryCopy().playError, true);
    updateControls();
    syncResponses();
  }
  function isCancelledStart(media: HTMLMediaElement) {
    const source = media.src || media.currentSrc;
    let request = speechSources.get(source) ?? speechRequest(source);
    const target = switchAttempt?.request;
    if (request?.cancelled) {
      if (cancelledRequests.delete(request) && switchAttempt && !cancelledRequests.size) {
        switchAttempt.requireIdentity = false;
      }
      // A later explicit click can reuse ChatGPT's cached URL for the same reply.
      const selected = responseLifecycle.response;
      const requested = target?.message ?? (selected && responseLifecycle.startDeadline > performance.now()
        ? selectionId(selected) || responseKey(selected) : null);
      if (requested !== request.message) return true;
      request = target ?? {message:requested, cancelled:false};
      if (speechSources.has(source)) speechSources.set(source, request);
    }
    if (target && request) return target.message !== request.message;
    // With two unlabelled deliveries either can arrive first. Never guess by order.
    if (!request && switchAttempt?.requireIdentity) {
      if (!switchAttempt.candidate) failSwitch(switchAttempt);
      return true;
    }
    if (!request && !target && cancelledRequests.size && source !== playback.url) return true;
    return cancelledSwitchSession === playback.sessionId && !target && responseLifecycle.startDeadline <= performance.now();
  }
  function rememberSpeechSource(source: string, request: SpeechRequest) {
    speechSources.set(source, request);
    if (speechSources.size > 64) speechSources.delete(speechSources.keys().next().value!);
  }
  async function playIdentifiedStream(media: HTMLMediaElement, source: string, play: () => Promise<void>) {
    const attempt = switchAttempt;
    const session = playback.sessionId;
    if (media.preload === 'none') media.load();
    const request = await streamingAudio.identify(source);
    if (request) rememberSpeechSource(source, request);
    if (source !== (media.src || media.currentSrc) || attempt !== switchAttempt || session !== playback.sessionId ||
        isCancelledStart(media)) {
      if (source === (media.src || media.currentSrc)) playback.recoverDisplacedHost(media);
      throw new DOMException('Reply switch cancelled', 'AbortError');
    }
    if (attempt) return playSwitchTarget(attempt, media, play);
    attachMedia(media, 'identified stream', responseLifecycle.manualRequested);
    return play();
  }
  async function playSwitchTarget(attempt: ReplySwitch, media: HTMLMediaElement, play: () => Promise<void>) {
    attempt.candidate?.abort();
    const candidate = new AbortController();
    attempt.candidate = candidate;
    media.addEventListener('error', () => failSwitch(attempt), {signal: candidate.signal});
    try {
      await playback.trySwitch(media, play, candidate.signal);
      if (candidate.signal.aborted || switchAttempt !== attempt || attempt.path !== location.pathname ||
          attempt.session !== playback.sessionId) throw new DOMException('Reply switch cancelled', 'AbortError');
    } catch (error) {
      if (!candidate.signal.aborted) failSwitch(attempt);
      throw error;
    }
    attachMedia(media, 'reply switch', true);
  }
  function anchorId(rows: ResponseObservation[]) {
    return activeMedia ? responseLifecycle.messageId : responseKey(idlePlayTarget(rows)?.element ?? null);
  }
  function neighbor(rows: ResponseObservation[], step: number, id = anchorId(rows)) {
    if (switchAttempt || responseLifecycle.startDeadline > performance.now() || !pageAllowsPlayer()) return null;
    if (!id) return null;
    const index = rows.findIndex(row => responseKey(row.element) === id);
    if (index < 0) return null;
    for (let i = index + step; i >= 0 && i < rows.length; i += step) {
      if (canRead(rows[i])) return rows[i];
    }
    return null;
  }
  function refreshNavigation(id?: string | null) {
    const enabled = getSavedSettings().firstPlayReply === 'in-view';
    rightRail?.classList.toggle('cgpt-ra-with-replies', enabled);
    if (!enabled) return;
    const anchor = id === undefined ? anchorId(responseRows) : id;
    for (const button of replyButtons) {
      const disabled = String(!neighbor(responseRows, Number(button.dataset.step), anchor));
      if (button.getAttribute('aria-disabled') !== disabled) button.setAttribute('aria-disabled', disabled);
    }
  }
  function switchReply(step: number) {
    if (getSavedSettings().firstPlayReply !== 'in-view') return;
    const rows = observeResponses();
    const row = neighbor(rows, step);
    if (!row?.read) return;
    const message = selectionId(row.element) || responseKey(row.element);
    if (!message) return;
    const origin = responseLifecycle.messageId, session = playback.sessionId, path = location.pathname;
    if (!canRead(row)) { showStatus(recoveryCopy().playError, true); return; }
    playback.pauseForSwitch();
    retryIntent++;
    reloadRead = null;
    responseLifecycle.manual(row.element);
    const request = {message, cancelled:false};
    const attempt: ReplySwitch = {
      origin, request, session, path,
      requireIdentity: Array.from(cancelledRequests).some(old => old.message !== message),
      timer: window.setTimeout(() => failSwitch(attempt), 30000)
    };
    switchAttempt = attempt;
    refreshNavigation();
    updateControls();
    const rect = row.element.getBoundingClientRect();
    const {top, bottom} = replyViewport(rows);
    if (rect.bottom <= top || rect.top >= bottom) row.element.scrollIntoView({block:'start', behavior:'instant'});
    dispatchingSpeech = request;
    try { row.read.click(); } finally { dispatchingSpeech = null; }
  }
  let scrollFrame = 0;
  function viewportChanged() {
    if (activeMedia || scrollFrame || getSavedSettings().firstPlayReply !== 'in-view') return;
    scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; refreshNavigation(refreshIdlePlay()); });
  }
  window.addEventListener('scroll', viewportChanged, {capture: true, passive: true});
  window.addEventListener('resize', viewportChanged);
  window.visualViewport?.addEventListener('scroll', viewportChanged);
  window.visualViewport?.addEventListener('resize', viewportChanged);
  function syncResponses() {
    if (wordExperiment && wordResponse && !pageAllowsPlayer()) { wordPlayer?.cancel(); wordResponse = null; }
    const rows = observeResponses();
    responseRows = rows;
    const foreground = !document.hidden && document.hasFocus() && pageAllowsPlayer();
    responseLifecycle.scan(location.pathname, getSavedSettings().autoReadResponses === true,
      foreground, !!activeMedia && (!playback.paused || playback.loading), rows);
    refreshNavigation(refreshIdlePlay());
    if (reloadRead) {
      if (reloadRead.path !== location.pathname || Date.now() > reloadRead.expires || activeMedia) { reloadRead = null; return; }
      const row = rows.find(item => item.id === reloadRead!.turn);
      if (foreground && row && !row.streaming && row.read && !row.read.disabled && selectionId(row.element) === reloadRead.message) {
        freshSpeech = {message: reloadRead.message, confirmed: false, since: performance.now(), expires: Date.now() + 30000};
        reloadRead = null;
        responseLifecycle.manual(row.element);
        row.read.click();
      }
    }
  }
  window.addEventListener('submit', event => { if (event.target instanceof Element && event.target.querySelector('[contenteditable], textarea')) responseLifecycle.submitted(); }, true);
  window.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
    const editor = event.target instanceof Element && event.target.closest<HTMLElement>('[contenteditable="true"], textarea');
    if (editor && editor.closest('form') &&
        (editor instanceof HTMLTextAreaElement ? editor.value : editor.textContent)?.trim()) responseLifecycle.submitted();
  }, true);
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href]');
    if (event.isTrusted && link?.origin === location.origin && link.pathname !== location.pathname) responseLifecycle.interrupted();
    if (event.target.closest('[data-testid="send-button"], form button[type="submit"], form button[aria-label="Send message" i]')) responseLifecycle.submitted();
    if (event.target.closest('[data-testid="stop-button"]')) responseLifecycle.interrupted();
    if (!event.isTrusted) return;
    const button = event.target.closest('button');
    const response = button && responseForReadButton(button);
    if (response) {
      clearSwitch();
      retryIntent++;
      reloadRead = null; freshSpeech = null;
      if (wordExperiment) {
        const now = performance.now();
        const ambiguous = wordIntent && now < wordIntent.until && wordIntent.response !== response;
        wordIntent = { response: ambiguous ? null : response, until: now + 30000 };
      }
      responseLifecycle.manual(response);
    }
  }, true);


  // Keep only a small byte-bounded cache. A Blob is a strong reference to the
  // complete audio payload, so an entry-count cap alone can retain too much.
  const MAX_BLOB_MAP_ENTRIES = 4;
  const MAX_BLOB_MAP_BYTES = 64 * 1024 * 1024;
  const blobURLMap = new Map<string, Blob>();
  let blobURLBytes = 0;

  function removeBlobURL(url: string): void {
    const blob = blobURLMap.get(url);
    if (!blob) return;

    blobURLBytes -= blob.size;
    blobURLMap.delete(url);
  }

  function pruneBlobMap(): void {
    while (blobURLMap.size > MAX_BLOB_MAP_ENTRIES || blobURLBytes > MAX_BLOB_MAP_BYTES) {
      const firstEntry = blobURLMap.entries().next().value as [string, Blob] | undefined;
      if (!firstEntry) break;
      removeBlobURL(firstEntry[0]);
    }
  }

  function rememberBlobURL(url: string, blob: Blob): void {
    removeBlobURL(url);
    blobURLMap.set(url, blob);
    blobURLBytes += blob.size;
    pruneBlobMap();
  }

  // Cached DOM state to completely eliminate flickering and redundant reflows
  const cache = {
    currentTimeStr: "",
    durationStr: "",
    isPaused: true,
    speed: 1,
    volume: 1,
    isMuted: false,
    controlsEnabled: false,
    leftWidth: "",
    leftX: "",
    leftY: "",
    rightX: "",
    rightY: "",
    isCollapsed: true,
    floatingHidden: false,
    lastBroadcast: 0,
    lastThemeCheck: "",
  };

  function log(...args: any[]) {
    if (CONFIG.debug) {
      console.log(
        "%c[ChatGPT Audio Controls]",
        "color:#3968c8;font-weight:700",
        ...args,
      );
    }
  }

  function warn(...args: any[]) {
    console.warn("[ChatGPT Audio Controls]", ...args);
  }

  let statusTimer = 0;
  function showStatus(message: string, error = false): void {
    if (!pageAllowsPlayer()) return;
    let status = document.getElementById('cgpt-ra-status');
    if (!status) { status = document.createElement('div'); status.id = 'cgpt-ra-status'; status.setAttribute('role', 'status'); document.body.append(status); }
    status.dir = languageDirection(settingsCache?.language);
    status.lang = resolveLanguage(settingsCache?.language);
    status.textContent = message;
    status.hidden = false;
    status.dataset.error = String(error);
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => { if (status) status.hidden = true; }, error ? 12000 : 4000);
  }
  function recoveryCopy() { return getReleaseCopy(settingsCache?.language); }

  function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }

  function formatTime(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";

    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;

    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    return `${minutes}:${String(secs).padStart(2, "0")}`;
  }

  function getSavedSpeed(): number {
    if (sessionSpeed !== null) return sessionSpeed;

    // Standalone playback restores the last player choice before settings defaults.
    if (standalone) {
      try {
        const saved = parseFloat(localStorage.getItem(CONFIG.speedStorage) || "");
        if (Number.isFinite(saved) && saved >= 0.25 && saved <= 4) return saved;
      } catch (_) {}
    }

    const configuredSpeed = Number(settingsCache?.defaultSpeed);
    if (Number.isFinite(configuredSpeed) && configuredSpeed >= 0.25 && configuredSpeed <= 4) {
      return configuredSpeed;
    }

    const n = parseFloat(localStorage.getItem(CONFIG.speedStorage) || "");
    return Number.isFinite(n) && n >= 0.25 && n <= 4 ? n : CONFIG.defaultSpeed;
  }

  function getSavedVolume(): number {
    if (sessionVolume !== null) return sessionVolume;

    if (standalone) {
      try {
        const saved = parseFloat(localStorage.getItem(CONFIG.volumeStorage) || "");
        if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved;
      } catch (_) {}
    }

    const configuredVolume = Number(settingsCache?.defaultVolume);
    if (Number.isFinite(configuredVolume) && configuredVolume >= 0 && configuredVolume <= 1) {
      return configuredVolume;
    }

    const n = parseFloat(localStorage.getItem(CONFIG.volumeStorage) || "");
    return Number.isFinite(n) && n >= 0 && n <= 1 ? n : CONFIG.defaultVolume;
  }

  function getSavedSettings(): Partial<ExtensionSettings> {
    if (settingsCache) return settingsCache;

    try {
      const raw = localStorage.getItem(CONFIG.settingsStorage);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function getI18n() {
    return getTranslations(settingsCache?.language);
  }

  function applyI18nLabels(): void {
    const t = getI18n();
    const settings = getSavedSettings();
    const step = settings.tapSeekSeconds || CONFIG.tapSeekSeconds;

    seekSlider?.setAttribute('aria-label', polishCopy(settingsCache?.language).seekPosition);

    for (const el of [leftRail, rightRail, floatingToggle]) if (el) { el.dir = languageDirection(settingsCache?.language); el.lang = resolveLanguage(settingsCache?.language); }
    if (floatingToggle) {
      floatingToggle.title = t.common.extensionName;
      floatingToggle.setAttribute("aria-label", t.content.tooltips.expand);
    }

    if (rightRail) {
      const backBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-back");
      if (backBtn) backBtn.title = t.content.tooltips.back.replace("{s}", String(step));

      const replyCopy = nextCopy(settingsCache?.language);
      for (const button of replyButtons) {
        const label = button.dataset.step === '1' ? replyCopy.nextReply : replyCopy.previousReply;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.querySelector('span')!.textContent = label;
      }
      const stopBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-stop");
      if (stopBtn) {
        const labels = nextCopy(settingsCache?.language);
        stopBtn.title = labels.stop + '\nShift + click · ' + labels.regenerate;
        stopBtn.setAttribute('aria-label', labels.stop);
        stopBtn.setAttribute('aria-description', 'Shift + click · ' + labels.regenerate);
      }
      const playBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-play");
      if (playBtn) { playBtn.title = platformKeys(t.content.tooltips.playPause); playBtn.dataset.defaultTitle = playBtn.title; }

      const forwardBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-forward");
      if (forwardBtn) forwardBtn.title = t.content.tooltips.forward.replace("{s}", String(step));

      const speedBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-speed-btn");
      if (speedBtn) speedBtn.title = t.content.tooltips.speed;

      const volBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-volume-btn");
      if (volBtn) {
        volBtn.title = `${t.content.tooltips.volume} · ${Math.round((activeMedia?.muted ? 0 : activeMedia?.volume ?? getSavedVolume()) * 100)}%`;
        volBtn.setAttribute('aria-label', volBtn.title);
      }

      const volSlider = rightRail.querySelector<HTMLInputElement>(".cgpt-ra-volume-slider");
      if (volSlider) volSlider.setAttribute("aria-label", t.content.tooltips.volumeSlider);

      const dlBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-download");
      if (dlBtn) dlBtn.title = t.content.tooltips.download;

      const helpBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-help-wrap .cgpt-ra-icon-btn");
      if (helpBtn) helpBtn.title = t.content.tooltips.shortcuts;

      const helpPopover = rightRail.querySelector<HTMLElement>(".cgpt-ra-popover.cgpt-ra-help");
      if (helpPopover) {
        helpPopover.innerHTML = `
          <div class="cgpt-ra-help-title">${t.content.shortcutsPopover.title}</div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.playPause}</span>
            <span class="cgpt-ra-shortcut-key">Space / K</span>
          </div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.back.replace("{s}", String(step))}</span>
            <span class="cgpt-ra-shortcut-key">${platformKeys("Alt")} + ←</span>
          </div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.forward.replace("{s}", String(step))}</span>
            <span class="cgpt-ra-shortcut-key">${platformKeys("Alt")} + →</span>
          </div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.slower}</span>
            <span class="cgpt-ra-shortcut-key">${platformKeys("Shift")} + ,</span>
          </div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.faster}</span>
            <span class="cgpt-ra-shortcut-key">${platformKeys("Shift")} + .</span>
          </div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.volumeScroll}</span>
            <span class="cgpt-ra-shortcut-key">${t.content.shortcutsPopover.volumeScrollKey}</span>
          </div>
          <div class="cgpt-ra-shortcut-row">
            <span>${t.content.shortcutsPopover.smoothScrub}</span>
            <span class="cgpt-ra-shortcut-key">${t.content.shortcutsPopover.smoothScrubKey.replace(/{s}/g, String(step))}</span>
          </div>
        `;
        const labels = commandLabels(settingsCache?.language, step);
        for (const command of COMMANDS) {
          if (!commandBindings[command]) continue;
          const commandRow = document.createElement('div'); commandRow.className = 'cgpt-ra-shortcut-row';
          const label = document.createElement('span'); label.textContent = labels[command].replace('{s}', String(step));
          const key = document.createElement('span'); key.className = 'cgpt-ra-shortcut-key'; key.textContent = commandBindings[command] ? platformKeys(commandBindings[command]) : recoveryCopy().unassigned;
          commandRow.append(label, key); helpPopover.append(commandRow);
        }
        if (/Android/i.test(navigator.userAgent)) {
          const scope = document.createElement('p'); scope.textContent = featureCopy(settingsCache?.language).desktopShortcuts; helpPopover.append(scope);
        }
        const links = document.createElement('div'); links.className = 'cgpt-ra-help-links'; helpPopover.append(links);
        const tourButton = document.createElement('button'); tourButton.type = 'button'; tourButton.textContent = tourCopy(settingsCache?.language).title;
        tourButton.onclick = () => {
          if (standalone) openStandaloneTour(settingsCache || DEFAULT_SETTINGS);
          else window.postMessage({ source: 'chatgpt-audio-controls-settings-bridge', type: 'CGPT_RA_OPEN_TOUR' }, '*');
        };
        links.append(tourButton);
        const settingsButton = document.createElement('button'); settingsButton.type = 'button'; settingsButton.textContent = t.popup.header.openOptions; settingsButton.onclick = () => dispatchAction('open-settings'); links.append(settingsButton);
      }

      const collapseBtn = rightRail.querySelector<HTMLElement>(".cgpt-ra-collapse-btn");
      if (collapseBtn) collapseBtn.title = t.content.tooltips.collapse;
    }

  }

  function installSettingsBridge(): void {
    window.addEventListener('message', event => {
      if (event.source === window && event.data?.source === 'chatgpt-audio-controls-settings-bridge' && event.data?.type === 'CGPT_RA_COMMAND' && isPlayerCommand(event.data.command) && getSavedSettings().enableShortcuts !== false) dispatchAction(event.data.command);
    });
    window.addEventListener("message", (event: MessageEvent) => {
      if (
        event.source !== window ||
        event.data?.source !== "chatgpt-audio-controls-settings-bridge" ||
        event.data?.type !== "CGPT_RA_SETTINGS_UPDATE"
      ) {
        return;
      }

      settingsCache = { ...DEFAULT_SETTINGS, ...event.data.settings } as ExtensionSettings;
      syncResponses();
      commandBindings = Object.fromEntries(COMMANDS.map(c => [c, typeof event.data.commands?.[c] === 'string' ? event.data.commands[c].slice(0, 80) : '']));
      if (!settingsCache.notifyDownloadReady) readyToast.clear();

      if (activeMedia) {
        try {
          activeMedia.playbackRate = getSavedSpeed();
          activeMedia.defaultPlaybackRate = getSavedSpeed();
          activeMedia.volume = getSavedVolume();
        } catch (_) {}
      }

      applyI18nLabels();
      updateControls();
      scheduleLayoutSync();
    });

    window.postMessage(
      {
        source: "chatgpt-audio-controls-settings-bridge",
        type: "CGPT_RA_SETTINGS_REQUEST",
      },
      "*",
    );
  }

  // ---------------------------------------------------------------------
  // Intelligent ChatGPT Theme & Accent Detection
  // ---------------------------------------------------------------------

  function parseColorToTheme(colorStr: string): string | null {
    if (!colorStr) return null;
    let str = colorStr.toLowerCase().trim();
    if (/^#[a-f0-9]{6}$/i.test(str)) str = `rgb(${parseInt(str.slice(1, 3), 16)}, ${parseInt(str.slice(3, 5), 16)}, ${parseInt(str.slice(5, 7), 16)})`;

    if (str.includes("green") || str === "#10a37f") return "green";
    if (str.includes("purple") || str.includes("violet") || str === "#8e55ea") return "purple";
    if (str.includes("orange") || str === "#f97316") return "orange";
    if (str.includes("pink") || str === "#ec4899") return "pink";
    if (str.includes("yellow") || str === "#eab308") return "yellow";
    if (str.includes("blue") || str === "#3968c8") return "blue";

    const rgbMatch = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (rgbMatch) {
      const r = parseInt(rgbMatch[1], 10);
      const g = parseInt(rgbMatch[2], 10);
      const b = parseInt(rgbMatch[3], 10);

      if (Math.max(r, g, b) - Math.min(r, g, b) < 24) return "black";
      if (g > r + 30 && g > b - 10 && g > 110) return "green";
      if (b > 140 && r > 90 && g < 130) return "purple";
      if (r > 190 && g > 70 && g < 180 && b < 80) return "orange";
      if (r > 190 && b > 110 && g < 150) return "pink";
      if (r > 170 && g > 140 && b < 80) return "yellow";
      if (b > r + 25 && b > g + 5) return "blue";
    }

    return null;
  }

  function activeThemeElements(): HTMLElement[] {
    const elements: HTMLElement[] = [];
    for (let el = getComposer(); el; el = el.parentElement) elements.push(el);
    if (!elements.includes(document.documentElement)) elements.push(document.body, document.documentElement);
    return elements.filter(Boolean);
  }

  function resolveActiveChatGPTTheme(): { chatTheme: string; accent?: string; accentText?: string } {
    const elements = activeThemeElements();
    const owner = elements.find(el => CHATGPT_THEME_KEYS.includes(el.getAttribute('data-chat-theme') || ''));
    const named = owner?.getAttribute('data-chat-theme');
    const style = getComputedStyle(owner || elements[0]);
    const read = (...keys: string[]) => keys.map(key => style.getPropertyValue(key).trim()).find(literalColor);
    const palette: Record<string, string> = { blue: '#3a83f7', green: '#53b559', purple: '#8952ee', orange: '#ee7c37', pink: '#f077af', yellow: '#f6c543', black: '#000000' };
    const accent = named ? (read('--theme-submit-btn-bg', `--${named}-theme-submit-btn-bg`) || palette[named]) :
      read('--color-background-accent-action', '--theme-submit-btn-bg', '--app-color-icon-accent', '--interactive-bg-accent-secondary-default');
    const accentText = read('--color-text-accent-action', '--theme-submit-btn-text') || (named === 'yellow' ? '#000000' : '#ffffff');
    const classes = elements.map(el => el.className).join(' ').toLowerCase();
    const classTheme = CHATGPT_THEME_KEYS.find(t => classes.includes(`theme-${t}`) || classes.includes(`chat-theme-${t}`));
    return { chatTheme: named || classTheme || parseColorToTheme(accent || '') || 'blue', accent: accent || (classTheme ? palette[classTheme] : undefined), accentText };
  }

  function detectAndCacheChatGPTTheme(): void {
    try {
      const isDark = document.documentElement.classList.contains("dark") ||
        !document.documentElement.classList.contains("light");

      const { chatTheme, accent, accentText } = resolveActiveChatGPTTheme();
      // Player nodes are body children, outside ChatGPT's themed composer subtree.
      for (const el of [leftRail, rightRail, floatingToggle]) {
        if (!el) continue;
        if (accent) el.style.setProperty('--cgpt-ra-accent', accent); else el.style.removeProperty('--cgpt-ra-accent');
        if (accentText) el.style.setProperty('--cgpt-ra-accent-text', accentText);
      }
      const themeKey = `${isDark ? "dark" : "light"}-${chatTheme}-${accent}-${accentText}`;

      if (cache.lastThemeCheck === themeKey) return;
      cache.lastThemeCheck = themeKey;

      const themeCache = {
        isDark,
        chatTheme, accent, accentText,
        updatedAt: Date.now(),
      };

      try { localStorage.setItem("cgpt-ra-theme-cache", JSON.stringify(themeCache)); } catch { /* Extension storage remains available through the bridge. */ }
      window.postMessage(
        {
          source: "chatgpt-audio-controls-settings-bridge",
          type: "CGPT_RA_THEME_UPDATE",
          theme: themeCache,
        },
        "*",
      );

      log("Synchronized ChatGPT Theme:", chatTheme, isDark ? "Dark" : "Light");
    } catch (_) {}
  }

  function broadcastLiveAudioState(force = false): void {
    const now = Date.now();
    if (!force && now - cache.lastBroadcast < 500) return;
    cache.lastBroadcast = now;

    const isPlaying = playback.playing;
    const current = playback.time;
    // Keep DOM highlighting off the synchronous native play interception path.
    if (wordExperiment) scheduleHighlight();
    const duration = playback.duration;
    const speed = activeMedia?.playbackRate || getSavedSpeed();
    const volume = activeMedia ? activeMedia.volume : getSavedVolume();

    const liveState = {
      hasMedia: Boolean(activeMedia),
      isPlaying,
      currentTime: current,
      duration,
      speed,
      volume,
      isMuted: Boolean(activeMedia?.muted || volume === 0),
      formattedCurrent: formatTime(current),
      formattedDuration: formatTime(duration),
      updatedAt: now,
    };

    try {
      localStorage.setItem("cgpt-ra-live-state", JSON.stringify(liveState));
    } catch (_) {}

    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      try {
        chrome.storage.local.set({ "cgpt-ra-live-state": liveState });
      } catch (_) {}
    }
  }

  // ---------------------------------------------------------------------
  // Audio capture / download interception (Leak-free)
  // ---------------------------------------------------------------------

  function looksLikeAudio(url: string, contentType: string): boolean {
    const u = String(url || "").toLowerCase();
    const type = String(contentType || "").toLowerCase();

    return (
      type.startsWith("audio/") ||
      type.includes("application/ogg") ||
      (type.includes("application/octet-stream") &&
        /(audio|speech|voice|tts|synth)/.test(u)) ||
      /\.(mp3|m4a|aac|wav|ogg|opus|webm)(?:$|\?)/i.test(u) ||
      /(read.?aloud|text.?to.?speech|tts|synthesi[sz]e|speech)/i.test(u)
    );
  }

  function rememberAudioBlob(blob: Blob, sourceURL = ""): void {
    if (blob.size && blob.size <= MAX_BLOB_MAP_BYTES && looksLikeAudio(sourceURL, blob.type)) rememberBlobURL(sourceURL, blob);
  }

  // Session-owned direct downloads must bypass our streaming interceptor: its
  // cleanup owns MediaSource requests and must not cancel this fallback.
  const retentionFetch: typeof fetch = PAGE.fetch.bind(PAGE);
  const streamingAudio = new StreamingAudioCapture();
  async function readAudio(response: Response, signal?: AbortSignal, progress?: () => void): Promise<Blob> {
    if (Number(response.headers.get('content-length')) > MAX_BLOB_MAP_BYTES || !response.body) {
      void response.body?.cancel().catch(() => {});
      throw new Error('Audio size unsupported');
    }
    const reader = response.body.getReader();
    const abort = () => { void reader.cancel(signal?.reason).catch(() => {}); };
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    try {
      while (true) {
        signal?.throwIfAborted();
        const { done, value } = await reader.read();
        signal?.throwIfAborted();
        if (done) break;
        if (value.byteLength) progress?.();
        size += value.byteLength;
        if (size > MAX_BLOB_MAP_BYTES) { void reader.cancel().catch(() => {}); throw new Error('Audio size unsupported'); }
        parts.push(value as Uint8Array<ArrayBuffer>);
      }
    } finally { signal?.removeEventListener('abort', abort); reader.releaseLock(); }
    if (!size) throw new Error('Empty audio');
    return new Blob(parts, { type: response.headers.get('content-type') || 'application/octet-stream' });
  }
  async function retainAudio(source: string, signal: AbortSignal): Promise<Blob> {
    if (!source) throw new Error('No audio source');
    const stream = streamingAudio.retain(source);
    if (stream) return stream;
    const cached = blobURLMap.get(source);
    if (cached) return cached;
    const response = await retentionFetch(source, { credentials: 'include', signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]) });
    if (!response.ok) throw new Error('Audio unavailable');
    return readAudio(response);
  }
  // Native dialogs temporarily obscure a shown prompt; only navigation or an
  // intentional hide should clear it. SupportPrompts handles modal deferral.
  const supportPrompts = new SupportPrompts(() => ({ language: settingsCache?.language, hidden: !isPlayerPage(location) || getSavedSettings().floatingUiHidden === true, composer: getComposer() }));
  const playback = new PlaybackSession(retainAudio, media => {
    activeMedia = media;
    if (media) installMediaListeners(media);
    updateControls();
    broadcastLiveAudioState(true);
    scheduleLayoutSync();
  }, () => showStatus(recoveryCopy().playError, true), ready => {
    readyToast.clear();
    if (ready && pageAllowsPlayer() && getSavedSettings().notifyDownloadReady !== false) readyToast.show(featureCopy(settingsCache?.language).ready, getI18n().content.tooltips.download, recoveryCopy().dismiss, languageDirection(settingsCache?.language), () => void downloadCurrentAudio(), resolveLanguage(settingsCache?.language));
  }, activity => {
    supportPrompts.observe(activity); responseLifecycle.activity(activity);
    if (activity.event === 'start') {
      clearSwitch('commit');
      refreshNavigation();
    }
    if (wordExperiment && activity.event === 'start') {
      const response = responseLifecycle.response;
      const manual = wordIntent?.response === response && wordIntent && performance.now() <= wordIntent.until;
      wordResponse = responseLifecycle.isAutomatic(activity.session) || manual ? response : null;
      wordIntent = null;
    }
    if (wordExperiment && activity.event === 'dispose') { wordResponse = null; wordPlayer?.cancel(); }
  });
  window.addEventListener('pagehide', () => { clearSwitch(); responseLifecycle.reset(); playback.dispose(); activeMedia = null; blobURLMap.clear(); blobURLBytes = 0; streamingAudio.clearExcept(); });

  function installObjectURLInterceptor(): void {
    try {
      const urlObj = PAGE.URL;
      if (!urlObj || urlObj.__cgptRAObjectURLHook) return;

      const originalCreate = urlObj.createObjectURL.bind(urlObj);
      const originalRevoke = urlObj.revokeObjectURL.bind(urlObj);

      urlObj.createObjectURL = function (object: any) {
        const url = originalCreate(object);
        const request = speechBlobs.get(object) ?? (object instanceof PAGE.Blob && !looksLikeAudio(url, object.type) ? null : dispatchingSpeech);
        if (request) rememberSpeechSource(url, request);
        if (PAGE.MediaSource && object instanceof PAGE.MediaSource) streamingAudio.register(object, url);

        try {
          if (object instanceof PAGE.Blob && object.size && looksLikeAudio(url, object.type)) {
            rememberBlobURL(url, object);
            rememberAudioBlob(object, url);
          }
        } catch (_) {}

        return url;
      };

      urlObj.revokeObjectURL = function (url: string) {
        speechSources.delete(url);
        removeBlobURL(url);
        return originalRevoke(url);
      };

      Object.defineProperty(urlObj, "__cgptRAObjectURLHook", {
        value: true,
        configurable: true,
      });
    } catch (error) {
      warn("Object URL interception failed:", error);
    }
  }

  function installFetchInterceptor(): void {
    try {
      if (!PAGE.fetch || PAGE.fetch.__cgptRAFetchHook) return;

      const originalFetch = PAGE.fetch.bind(PAGE);

      async function wrappedFetch(...args: any[]) {
        const inputURL = typeof args[0] === 'string' ? args[0] : args[0]?.url || args[0]?.href || '';
        const signal = args[1]?.signal || args[0]?.signal;
        const audio = looksLikeAudio(inputURL, '') && !signal?.aborted;
        const request = audio ? speechRequest(inputURL) : null;
        const capture = audio ? streamingAudio.begin(signal, request ?? undefined) : null;
        let response: Response;
        try {
          // ChatGPT aborts its reader on Pause. Keep only the recognized audio
          // request alive for bounded retention; all other fetches are untouched.
          const init = capture ? { ...args[1], signal: capture.controller.signal } : null;
          if (init && restartingReadControl) init.cache = 'no-store';
          const retry = freshSpeech;
          const url = init && retry ? new URL(inputURL, location.href) : null;
          const matches = retry && retry.expires > Date.now() && url && matchesFreshSpeech(url, retry.message);
          if (init && matches) init.cache = 'no-store';
          response = await originalFetch(...(init ? [args[0], init] : args));
          if (matches && retry === freshSpeech && response.ok && /^audio\//i.test(response.headers.get('content-type') || '')) retry.confirmed = true;
        } catch (error) {
          if (capture) streamingAudio.complete(capture, Promise.reject(error));
          throw error;
        }

        try {
          const requestURL =
            typeof args[0] === "string"
              ? args[0]
              : args[0]?.url || response.url || "";

          const type = response.headers?.get("content-type") || "";

          if (looksLikeAudio(requestURL, type)) {
            if (request) {
              const blob = response.blob.bind(response);
              response.blob = async () => {
                const data = await blob();
                speechBlobs.set(data, request);
                return data;
              };
            }
            const pending = readAudio(response.clone(), capture?.retentionController.signal,
              capture ? () => streamingAudio.progress(capture) : undefined);
            if (capture) streamingAudio.complete(capture, pending);
            void pending.catch(() => {});
            if (request && capture) streamingAudio.trackResponse(response, capture);
          } else if (capture) streamingAudio.complete(capture, Promise.reject(new Error('Not audio')));
        } catch (_) {}

        return response;
      }

      wrappedFetch.__cgptRAFetchHook = true;
      PAGE.fetch = wrappedFetch;

      log("fetch() audio capture installed");
    } catch (error) {
      warn("fetch interception failed:", error);
    }
  }

  function installStreamingInterceptor(): void {
    const source = PAGE.MediaSource?.prototype;
    const buffer = PAGE.SourceBuffer?.prototype;
    if (!source || !buffer || source.__cgptRAStreamHook) return;
    const add = source.addSourceBuffer, append = buffer.appendBuffer;
    source.addSourceBuffer = function (...args: any[]) {
      const result = add.apply(this, args);
      streamingAudio.addBuffer(this, result);
      return result;
    };
    buffer.appendBuffer = function (data: ArrayBuffer | ArrayBufferView) {
      const result = append.call(this, data);
      streamingAudio.append(this, data);
      return result;
    };
    Object.defineProperty(source, '__cgptRAStreamHook', { value: true, configurable: true });
  }

  function installXHRInterceptor(): void {
    try {
      const proto = PAGE.XMLHttpRequest?.prototype;
      if (!proto || proto.__cgptRAXHRHook) return;

      const originalOpen = proto.open;
      const originalSend = proto.send;

      proto.open = function (method: string, url: string, ...rest: any[]) {
        this.__cgptRAURL = String(url || "");
        return originalOpen.call(this, method, url, ...rest);
      };

      proto.send = function (...args: any[]) {
        const request = speechRequest(this.__cgptRAURL || '');
        const done = () => {
          if (this.readyState !== PAGE.XMLHttpRequest.DONE) return;
          this.removeEventListener('readystatechange', done);
          try {
            const type = this.getResponseHeader("content-type") || "";
            const url = this.responseURL || this.__cgptRAURL || "";
            if (!looksLikeAudio(url, type)) return;
            if (this.response instanceof PAGE.Blob) {
              if (request) speechBlobs.set(this.response, request);
              rememberAudioBlob(this.response, url);
            } else if (this.response instanceof PAGE.ArrayBuffer) {
              rememberAudioBlob(new Blob([this.response], { type }), url);
            }
          } catch (_) {}
        };
        // DONE precedes load even when the page assigned onload before send().
        this.addEventListener('readystatechange', done);
        try { return originalSend.apply(this, args); }
        catch (error) { this.removeEventListener('readystatechange', done); throw error; }
      };

      Object.defineProperty(proto, "__cgptRAXHRHook", {
        value: true,
        configurable: true,
      });
    } catch (error) {
      warn("XHR interception failed:", error);
    }
  }

  // ---------------------------------------------------------------------
  // Media interception
  // ---------------------------------------------------------------------

  function getSeekInfo(media = activeMedia): { start: number; end: number; seekable: boolean } {
    if (!media) return { start: 0, end: 0, seekable: false };

    try {
      if (playback.isOwned(media) && playback.duration > 0) return { start: 0, end: playback.duration, seekable: true };
      if (Number.isFinite(media.duration) && media.duration > 0) {
        return { start: 0, end: media.duration, seekable: true };
      }

      if (media.seekable?.length) {
        return {
          start: media.seekable.start(0),
          end: media.seekable.end(media.seekable.length - 1),
          seekable: true,
        };
      }

      if (media.buffered?.length) {
        return {
          start: 0,
          end: media.buffered.end(media.buffered.length - 1),
          seekable: true,
        };
      }
    } catch (_) {}

    return { start: 0, end: 0, seekable: false };
  }

  function isReadAloudMedia(media: HTMLMediaElement): boolean {
    if (media.tagName !== "AUDIO") return false;

    const source = media.src || media.currentSrc || "";
    return (
      blobURLMap.has(source) ||
      speechSources.has(source) ||
      streamingAudio.has(source) ||
      looksLikeAudio(source, "")
    );
  }

  function attachMedia(media: HTMLMediaElement, reason = "detected", explicitNativePlay = false): void {
    if (!media || playback.isOwned(media) || typeof media.play !== "function" || !isReadAloudMedia(media)) return;

    const source = media.src || media.currentSrc;
    const changed = activeMedia !== media || playback.url !== source;
    playback.attach(media, explicitNativePlay);
    if (playback.media !== media) return;
    if (explicitNativePlay) responseLifecycle.nativeReplay();
    if (changed) {
      streamingAudio.clearExcept(source);
      for (const url of blobURLMap.keys()) if (url !== source) removeBlobURL(url);
    }
    activeMedia = media;
    if (changed) {
      userForcedExpand = true;
      userForcedCollapsed = false;
    }

    if (changed) {
      try {
        media.playbackRate = getSavedSpeed();
        media.defaultPlaybackRate = getSavedSpeed();
        media.volume = getSavedVolume();
      } catch (_) {}
    }


    if (changed) installMediaListeners(media);

    setControlsEnabled(true);
    updateControls();
    broadcastLiveAudioState(true);
    scheduleLayoutSync();

    log("Attached media:", reason, media);
  }

  function installMediaListeners(media: HTMLMediaElement): void {
    if (mediaListenersInstalled.has(media)) return;
    mediaListenersInstalled.add(media);

    [
      "loadedmetadata",
      "durationchange",
      "timeupdate",
      "ratechange",
      "volumechange",
      "play",
      "pause",
      "ended",
      "canplay",
    ].forEach((name) => {
      media.addEventListener(name, () => {
        if (activeMedia === media) {
          updateControls();
          broadcastLiveAudioState();
          if (name === "play" || name === "pause" || name === "ended") {
            scheduleLayoutSync();
          }
        }
      });
    });
  }

  function installMediaInterceptor(): void {
    try {
      const proto = PAGE.HTMLMediaElement?.prototype;
      if (!proto || proto.__cgptRAV4Hook) return;

      const originalPlay = proto.play;
      const originalPause = proto.pause;

      proto.play = function (...args: any[]) {
        let isReadAloud = false;
        try {
          isReadAloud = !playback.isOwned(this) && isReadAloudMedia(this);
          const source = this.src || this.currentSrc;
          if (isReadAloud && (switchAttempt?.requireIdentity || cancelledRequests.size) &&
              streamingAudio.has(source) && !speechSources.has(source) && source !== playback.url) {
            return playIdentifiedStream(this, source, () => originalPlay.apply(this, args));
          }
          if (isReadAloud && isCancelledStart(this)) {
            playback.recoverDisplacedHost(this);
            return Promise.reject(new DOMException('Reply switch cancelled', 'AbortError'));
          }
          if (isReadAloud && switchAttempt) {
            return playSwitchTarget(switchAttempt, this, () => originalPlay.apply(this, args));
          }
          if (isReadAloud && freshSpeech) {
            const retry = freshSpeech;
            // Native code may have captured fetch before our hook was installed.
            const fresh = retry.expires > Date.now() && (retry.confirmed || performance.getEntriesByType('resource')
              .some(entry => entry.startTime >= retry.since && (entry as PerformanceResourceTiming).transferSize > 0 &&
                matchesFreshSpeech(new URL(entry.name), retry.message)));
            freshSpeech = null;
            if (!fresh) {
              showStatus(recoveryCopy().playError, true);
              return Promise.reject(new DOMException('No fresh speech response', 'AbortError'));
            }
          }
          if (isReadAloud) attachMedia(this, "play() intercepted", responseLifecycle.manualRequested);
        } catch (error) { warn('Controls could not attach; native playback continues', error); }

        const result = originalPlay.apply(this, args);

        queueMicrotask(() => {
          try {
            if (!isReadAloud) return;
            this.playbackRate = getSavedSpeed();
            this.defaultPlaybackRate = getSavedSpeed();
            this.volume = getSavedVolume();
            updateControls();
            broadcastLiveAudioState(true);
          } catch (error) { warn('Controls could not refresh; native playback continues', error); }
        });

        return result;
      };

      proto.pause = function (...args: any[]) {
        const result = originalPause.apply(this, args);

        if (this === activeMedia) {
          queueMicrotask(() => {
            updateControls();
            broadcastLiveAudioState(true);
            scheduleLayoutSync();
          });
        }

        return result;
      };

      Object.defineProperty(proto, "__cgptRAV4Hook", {
        value: true,
        configurable: true,
      });

      log("HTMLMediaElement hook installed");
    } catch (error) {
      warn("Media hook failed:", error);
    }
  }

  // ---------------------------------------------------------------------
  // UI Building
  // ---------------------------------------------------------------------

  function buildUI(): void {
    if (leftRail || !document.body) return;

    floatingToggle = document.createElement("button");
    floatingToggle.id = "cgpt-ra-floating-toggle";
    floatingToggle.type = "button";
    floatingToggle.innerHTML = getLucideSvg("chevron-up");

    floatingToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleCollapsed();
    });

    leftRail = document.createElement("div");
    leftRail.id = "cgpt-ra-left";
    leftRail.className = "cgpt-ra-no-media cgpt-ra-collapsed";

    leftRail.innerHTML = `
      <div class="cgpt-ra-progress-row">
        <span class="cgpt-ra-time">
          <span class="cgpt-ra-current">0:00</span>/<span class="cgpt-ra-duration">0:00</span>
        </span>

        <div class="cgpt-ra-seek-wrap">
          <input class="cgpt-ra-range cgpt-ra-seek-slider cgpt-ra-media-control"
                 type="range" min="0" max="100" step="0.01" value="0" disabled>
        </div>
      </div>
    `;

    rightRail = document.createElement("div");
    rightRail.id = "cgpt-ra-right";
    rightRail.className = "cgpt-ra-no-media cgpt-ra-collapsed";

    rightRail.innerHTML = `
      <div class="cgpt-ra-transport-row">
        <button class="cgpt-ra-icon-btn cgpt-ra-play cgpt-ra-media-control"
                disabled>
          ${getLucideSvg("play")}
        </button>

        <button class="cgpt-ra-icon-btn cgpt-ra-stop cgpt-ra-media-control" disabled>${getLucideSvg("square")}</button>
        <button class="cgpt-ra-icon-btn cgpt-ra-seek10 cgpt-ra-back cgpt-ra-media-control"
                disabled>
          ${getLucideSvg("rotate-ccw")}
          <span class="cgpt-ra-ten">10</span>
        </button>

        <button class="cgpt-ra-icon-btn cgpt-ra-seek10 cgpt-ra-forward cgpt-ra-media-control"
                disabled>
          ${getLucideSvg("rotate-cw")}
          <span class="cgpt-ra-ten">10</span>
        </button>
      </div>

      <div class="cgpt-ra-reply-nav">
        <button type="button" class="cgpt-ra-icon-btn" data-step="-1">${getLucideSvg('skip-back')}<span></span></button>
        <button type="button" class="cgpt-ra-icon-btn" data-step="1">${getLucideSvg('skip-forward')}<span></span></button>
      </div>
      <div class="cgpt-ra-speed-wrap cgpt-ra-media-control">
        <button class="cgpt-ra-icon-btn cgpt-ra-speed-btn" disabled>
          ${getSavedSpeed()}×
        </button>
        <div class="cgpt-ra-popover cgpt-ra-speed-menu"></div>
      </div>

      <div class="cgpt-ra-volume-wrap cgpt-ra-media-control">
        <button class="cgpt-ra-icon-btn cgpt-ra-volume-btn" disabled>
          ${getLucideSvg("volume-2")}
        </button>
        <div class="cgpt-ra-volume-popover">
          <input class="cgpt-ra-range cgpt-ra-volume-slider"
                 type="range" min="0" max="1" step="0.01"
                 value="${getSavedVolume()}">
          <span class="cgpt-ra-volume-value">${Math.round(getSavedVolume() * 100)}%</span>
        </div>
      </div>

      <button class="cgpt-ra-icon-btn cgpt-ra-download cgpt-ra-media-control"
              disabled>
        ${getLucideSvg("download")}
      </button>

      <div class="cgpt-ra-help-wrap">
        <button class="cgpt-ra-icon-btn">
          ${getLucideSvg("circle-help")}
        </button>
        <div class="cgpt-ra-popover cgpt-ra-help"></div>
      </div>

    `;

    document.body.append(floatingToggle, leftRail, rightRail);

    playerLayout = new PlayerLayout(leftRail, rightRail, floatingToggle, scheduleLayoutSync, () => showStatus(recoveryCopy().savedError, true), () => settingsCache?.language);
    seekSlider = leftRail.querySelector(".cgpt-ra-seek-slider");
    currentLabel = leftRail.querySelector(".cgpt-ra-current");
    durationLabel = leftRail.querySelector(".cgpt-ra-duration");
    playButton = rightRail.querySelector(".cgpt-ra-play");

    replyButtons = Array.from(rightRail.querySelectorAll<HTMLButtonElement>('.cgpt-ra-reply-nav button'));
    for (const b of replyButtons) b.onclick = () => switchReply(Number(b.dataset.step));
    speedButton = rightRail.querySelector(".cgpt-ra-speed-btn");
    speedMenu = rightRail.querySelector(".cgpt-ra-speed-menu");
    volumeWrap = rightRail.querySelector(".cgpt-ra-volume-wrap");
    volumeSlider = rightRail.querySelector(".cgpt-ra-volume-slider");
    if (volumeSlider) updateRangeFill(volumeSlider);
    volumeLabel = rightRail.querySelector(".cgpt-ra-volume-value");
    downloadButton = rightRail.querySelector(".cgpt-ra-download");

    CONFIG.speeds.forEach((speed) => {
      const item = document.createElement("button");
      item.className = "cgpt-ra-speed-option";
      item.type = "button";
      item.dataset.speed = String(speed);
      item.textContent = `${speed}×`;

      item.addEventListener("click", () => {
        setSpeed(speed);
        rightRail?.querySelector(".cgpt-ra-speed-wrap")?.classList.remove("cgpt-open");
      });

      speedMenu?.appendChild(item);
    });

    speedButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      rightRail?.querySelector(".cgpt-ra-speed-wrap")?.classList.toggle("cgpt-open");
      playerLayout?.positionPopovers();
    });

    document.addEventListener('click', event => {
      if (!(event.target instanceof Node) || !rightRail?.contains(event.target)) {
        rightRail?.querySelectorAll('.cgpt-open').forEach(el => el.classList.remove('cgpt-open'));
        playerLayout?.positionPopovers();
      }
    });
    for (const selector of ['.cgpt-ra-help-wrap', '.cgpt-ra-volume-wrap']) {
      const wrap = rightRail.querySelector<HTMLElement>(selector);
      wrap?.querySelector('button')?.addEventListener('click', event => { event.stopPropagation(); wrap.classList.toggle('cgpt-open'); playerLayout?.positionPopovers(); });
    }
    rightRail.addEventListener('click', () => playerLayout?.positionPopovers());


    playButton?.addEventListener("click", togglePlayback);
    rightRail.querySelector<HTMLButtonElement>(".cgpt-ra-stop")?.addEventListener("click", event =>
      dispatchAction(event.shiftKey ? 'regenerate-audio' : 'stop-audio'));

    installHoldSeek(rightRail.querySelector(".cgpt-ra-back") as HTMLElement, -1);
    installHoldSeek(rightRail.querySelector(".cgpt-ra-forward") as HTMLElement, 1);

    seekSlider?.addEventListener("pointerdown", () => {
      sliderDragging = true;
    });

    seekSlider?.addEventListener("input", () => {
      if (!activeMedia || !seekSlider || !currentLabel) return;
      updateRangeFill(seekSlider);
      const target = parseFloat(seekSlider.value);
      seekAbsolute(target, false);
      currentLabel.textContent = formatTime(target);
    });

    const finishSeek = () => {
      if (!sliderDragging || !seekSlider) return;
      sliderDragging = false;
      seekAbsolute(parseFloat(seekSlider.value), true);
    };

    seekSlider?.addEventListener("pointerup", finishSeek);
    seekSlider?.addEventListener("pointercancel", finishSeek);

    volumeSlider?.addEventListener("input", () => {
      if (!volumeSlider) return;
      setVolume(parseFloat(volumeSlider.value));
    });

    volumeWrap?.addEventListener(
      "wheel",
      (event: WheelEvent) => {
        event.preventDefault();
        event.stopPropagation();
        const delta = event.deltaY < 0 ? 0.05 : -0.05;
        const current = activeMedia ? activeMedia.volume : getSavedVolume();
        setVolume(clamp(current + delta, 0, 1));
        showVolumeLevel();
      },
      { passive: false }
    );

    downloadButton?.addEventListener("click", downloadCurrentAudio);

    applyI18nLabels();
    setControlsEnabled(Boolean(activeMedia));
    refreshNavigation(refreshIdlePlay());
    detectAndCacheChatGPTTheme();
    syncComposerLayout();
  }

  function setControlsEnabled(enabled: boolean): void {
    if (!leftRail || !rightRail || cache.controlsEnabled === enabled) return;
    cache.controlsEnabled = enabled;

    leftRail.classList.toggle("cgpt-ra-no-media", !enabled);
    rightRail.classList.toggle("cgpt-ra-no-media", !enabled);

    leftRail.querySelectorAll<HTMLButtonElement | HTMLInputElement>("input").forEach((el) => {
      el.disabled = !enabled;
    });

    rightRail
      .querySelectorAll<HTMLButtonElement | HTMLInputElement>(
        ".cgpt-ra-transport-row button, .cgpt-ra-speed-btn, .cgpt-ra-volume-btn, .cgpt-ra-volume-slider, .cgpt-ra-download",
      )
      .forEach((el) => {
        el.disabled = !enabled;
      });

    const helpButton = rightRail.querySelector<HTMLButtonElement>(".cgpt-ra-help-wrap > button");
    if (helpButton) helpButton.disabled = false;

  }

  // ---------------------------------------------------------------------
  // Layout Alignment
  // ---------------------------------------------------------------------

  let layoutRaf: number | null = null;
  function scheduleLayoutSync(): void {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(() => {
      layoutRaf = null;
      syncComposerLayout();
    });
  }

  let observedComposer: HTMLElement | null = null;
  const composerObserver = new ResizeObserver(scheduleLayoutSync);
  const composerAttributes = new MutationObserver(scheduleLayoutSync);
  let conversationPath = location.pathname;
  function pageAllowsPlayer(): boolean {
    if (!isPlayerPage(location)) return false;
    // Settings can be a modal over a chat without changing the pathname.
    return !Array.from(document.querySelectorAll<HTMLElement>('dialog[open], [aria-modal="true"]')).some(el =>
      !el.closest('[id^="cgpt-ra"]') && el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== 'hidden');
  }
  function getLegacyDockComposer(): HTMLElement | null {
    const candidates = document.querySelectorAll<HTMLElement>('[data-chatgpt-composer], [data-type="unified-composer"]');
    const composer = Array.from(candidates).find(el => el.getBoundingClientRect().height > 0 && el.querySelector('[data-composer-markdown], #prompt-textarea, [data-testid="composer-text-input"], .ProseMirror[contenteditable="true"], [aria-label="Ask ChatGPT"]'));
    // Prefer the painted composer surface over a surrounding form or embedded editor.
    const isComposerEditor = (el: HTMLElement) => !el.closest('article, [data-message-author-role], [data-testid^="conversation-turn"], [data-writing-block]') && el.getBoundingClientRect().height > 0;
    const editor = Array.from(document.querySelectorAll<HTMLElement>('.ProseMirror[contenteditable="true"][aria-label="Ask ChatGPT"]')).find(isComposerEditor);
    if (editor) {
      for (let parent = editor.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent), r = parent.getBoundingClientRect();
        if (r.width > 180 && (parent.classList.contains('cgpt-ra-composer-joined') || parseFloat(style.borderTopLeftRadius) >= 12) && style.backgroundColor !== 'rgba(0, 0, 0, 0)') return parent;
      }
    }
    if (composer) return composer;
    const prompt = Array.from(document.querySelectorAll<HTMLElement>('#prompt-textarea, [data-testid="composer-text-input"], .ProseMirror[contenteditable="true"], [aria-label="Ask ChatGPT"], textarea[placeholder*="Ask"]')).find(isComposerEditor);
    return prompt?.closest('form') || prompt?.parentElement || null;
  }

  function getComposer(): HTMLElement | null {
    if (playerLayout?.usesComposerDock) return getLegacyDockComposer();
    const editors = '#prompt-textarea, [data-testid="composer-text-input"], [data-composer-markdown][contenteditable="true"], .ProseMirror[contenteditable="true"], [aria-label="Ask ChatGPT"], textarea[placeholder*="Ask"]';
    const isComposerEditor = (el: HTMLElement) => {
      if (el.closest('article, [data-message-author-role], [data-testid^="conversation-turn"], [data-writing-block], [aria-hidden="true"], [inert]')) return false;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility !== 'visible') return false;
      for (let parent: HTMLElement | null = el; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (parent.hidden || style.display === 'none' || style.opacity === '0' || style.contentVisibility === 'hidden') return false;
      }
      return true;
    };
    const candidates = document.querySelectorAll<HTMLElement>('[data-chatgpt-composer], [data-type="unified-composer"]');
    const composer = Array.from(candidates).find(el => isComposerEditor(el) && Array.from(el.querySelectorAll<HTMLElement>(editors)).some(isComposerEditor));
    // Labels change with ChatGPT modes and languages. Locate the editor by its
    // structure, then sample its actual painted surface rather than a square wrapper.
    // Writing canvases/code editors can also be ProseMirror and live outside a
    // conversation article. A focused response editor is never a better match
    // than the actual prompt's structural identity.
    const rank = (el: HTMLElement) => el.matches('#prompt-textarea, [data-testid="composer-text-input"]') ? 4
      : el.matches('[data-composer-markdown]') ? 3 : el.matches('[aria-label="Ask ChatGPT"], textarea[placeholder*="Ask"]') ? 2 : 1;
    const editor = Array.from((composer || document).querySelectorAll<HTMLElement>(editors)).filter(isComposerEditor)
      .sort((a,b) => rank(b) - rank(a) || Number(b === document.activeElement) - Number(a === document.activeElement))[0];
    if (editor) {
      let painted: HTMLElement | null = null;
      for (let parent = editor.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const style = getComputedStyle(parent), r = parent.getBoundingClientRect();
        if (r.width > 180 && parseFloat(style.borderTopLeftRadius) >= 12 && style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          painted ||= parent;
          // A styled editor inset is not the composer surface. Prefer the
          // nearest painted shell that also owns its native action controls.
          if (parent.querySelector('button, [role="button"]')) return parent;
        }
        if (parent.matches('form, [data-chatgpt-composer], [data-type="unified-composer"]')) break;
      }
      if (painted) return painted;
    }
    if (composer) return composer;
    return editor?.closest('form') || editor?.parentElement || null;
  }

  function syncComposerLayout(): void {
    if (!leftRail || !rightRail || !floatingToggle) return;

    if (location.pathname !== conversationPath) {
      conversationPath = location.pathname;
      playback.dispose(); activeMedia = null; userForcedExpand = false; streamingAudio.clearExcept();
      blobURLMap.clear(); blobURLBytes = 0;
      updateControls();
    }
    const allowed = pageAllowsPlayer();
    playerLayout?.setPageVisible(allowed);
    if (!allowed) {
      readyToast.clear();
      const status = document.getElementById('cgpt-ra-status'); if (status) status.hidden = true;
      return;
    }
    const composer = getComposer();
    if (composer !== observedComposer) {
      composerObserver.disconnect();
      composerAttributes.disconnect();
      observedComposer = composer;
      for (let parent: HTMLElement | null = composer; parent; parent = parent.parentElement) {
        composerObserver.observe(parent);
        composerAttributes.observe(parent, { attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-state'] });
      }
    }
    const settings = getSavedSettings();
    const hasSession = Boolean(activeMedia && !activeMedia.ended);
    const shouldExpand = !userForcedCollapsed && (hasSession || userForcedExpand);
    const visible = floatingVisibility(Boolean(settings.floatingUiHidden), settings.floatingUiHideMode || 'idle-only', hasSession, shouldExpand);
    leftRail.classList.toggle('cgpt-ra-collapsed', !visible.player);
    rightRail.classList.toggle('cgpt-ra-collapsed', !visible.player);
    floatingToggle.classList.toggle('cgpt-ra-hidden', !(visible.launcher || visible.player));
    floatingToggle.setAttribute('aria-expanded', String(visible.player));
    floatingToggle.setAttribute('aria-label', visible.player ? getI18n().content.tooltips.collapse : getI18n().content.tooltips.expand);
    cache.isCollapsed = !visible.player;
    cache.floatingHidden = !visible.launcher;
    playerLayout?.sync(composer, visible.player);
  }

  function installHoldSeek(button: HTMLElement | null, direction: number): void {
    if (!button) return;

    let holding = false;
    let holdStarted = 0;
    let lastFrame = 0;
    let becameHold = false;
    let smoothScrubbingEnabled = true;
    let raf: number | null = null;
    let pointerId: number | null = null;

    const frame = (now: number) => {
      if (!holding) return;
      if (!smoothScrubbingEnabled) return;

      const heldFor = (now - holdStarted) / 1000;

      if (heldFor < 0.28) {
        raf = requestAnimationFrame(frame);
        return;
      }

      becameHold = true;

      if (!lastFrame) lastFrame = now;
      const dt = Math.max(0, (now - lastFrame) / 1000);
      lastFrame = now;

      let seekRate: number;
      if (heldFor < 1.5) seekRate = 4;
      else if (heldFor < 3) seekRate = 10;
      else if (heldFor < 6) seekRate = 25;
      else seekRate = 50;

      seekRelative(direction * seekRate * dt, false);
      updateControls();

      raf = requestAnimationFrame(frame);
    };

    button.addEventListener("pointerdown", (event: PointerEvent) => {
      if ((button as HTMLButtonElement).disabled || event.button !== 0) return;

      event.preventDefault();

      holding = true;
      pointerId = event.pointerId;
      becameHold = false;
      smoothScrubbingEnabled = getSavedSettings().smoothScrubbing !== false;
      holdStarted = performance.now();
      lastFrame = 0;

      try {
        button.setPointerCapture(event.pointerId);
      } catch (_) {}

      raf = requestAnimationFrame(frame);
    });

    const stop = (event: PointerEvent) => {
      if (!holding) return;
      if (event.pointerId !== pointerId) return;
      holding = false;

      if (raf) cancelAnimationFrame(raf);

      if (!becameHold) {
        const step = getSavedSettings().tapSeekSeconds || CONFIG.tapSeekSeconds;
        seekRelative(direction * step);
      }

      try {
        if (pointerId !== null && button.hasPointerCapture(pointerId)) {
          button.releasePointerCapture(pointerId);
        }
      } catch (_) {}

      pointerId = null;
    };

    button.addEventListener("pointerup", stop);
    button.addEventListener("pointercancel", stop);
    button.addEventListener("lostpointercapture", stop);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function seekAbsolute(target: number, update = true): void {
    if (!activeMedia) return;

    const info = getSeekInfo(activeMedia);
    if (!info.seekable) return;

    target = clamp(target, info.start, info.end);

    try {
      playback.seek(target);
    } catch (error) {
      warn("Seek failed:", error);
    }

    if (update) updateControls();
  }

  function seekRelative(seconds: number, update = true): void {
    if (!activeMedia) return;
    seekAbsolute((playback.time) + seconds, update);
  }

  // ---------------------------------------------------------------------
  // Playback / speed / volume with DOM Cache
  // ---------------------------------------------------------------------

  function togglePlayback(): void {
    if (switchAttempt) return;
    if (!activeMedia) {
      const row = idlePlayTarget(observeResponses());
      if (!row?.read) return;
      retryIntent++;
      responseLifecycle.manual(row.element);
      refreshIdlePlay();
      row.read.click();
      return;
    }
    playback.toggle();
    updateControls();
    broadcastLiveAudioState(true);
    scheduleLayoutSync();
  }

  function setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed <= 0) return;

    sessionSpeed = speed;
    localStorage.setItem(CONFIG.speedStorage, String(speed));

    if (activeMedia) {
      try {
        activeMedia.playbackRate = speed;
        activeMedia.defaultPlaybackRate = speed;
      } catch (_) {}
    }

    updateControls();
    broadcastLiveAudioState(true);
  }

  function setVolume(volume: number): void {
    volume = clamp(volume, 0, 1);

    sessionVolume = volume;
    localStorage.setItem(CONFIG.volumeStorage, String(volume));

    if (activeMedia) {
      try {
        activeMedia.volume = volume;
        activeMedia.muted = false;
      } catch (_) {}
    }

    updateControls();
    broadcastLiveAudioState(true);
  }

  let volumeFeedbackTimer: ReturnType<typeof setTimeout> | undefined;
  function showVolumeLevel(): void {
    if (!volumeWrap) return;
    clearTimeout(volumeFeedbackTimer);
    const level = `${Math.round((activeMedia?.muted ? 0 : activeMedia?.volume ?? getSavedVolume()) * 100)}%`;
    let feedback = volumeWrap.querySelector<HTMLElement>('.cgpt-ra-volume-feedback');
    if (!feedback) {
      feedback = document.createElement('span'); feedback.className = 'cgpt-ra-volume-feedback';
      feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite'); volumeWrap.append(feedback);
    }
    feedback.textContent = level; feedback.hidden = false;
    const trigger = volumeWrap.getBoundingClientRect(), box = feedback.getBoundingClientRect(), view = window.visualViewport;
    const left = (view?.offsetLeft || 0) + 8, top = (view?.offsetTop || 0) + 8;
    feedback.style.left = Math.max(left, Math.min(left + (view?.width || innerWidth) - box.width - 16, trigger.x + (trigger.width - box.width) / 2)) + 'px';
    feedback.style.top = (trigger.top - box.height - 6 >= top ? trigger.top - box.height - 6 : Math.min(top + (view?.height || innerHeight) - box.height - 16, trigger.bottom + 6)) + 'px';
    volumeFeedbackTimer = setTimeout(() => { if (feedback) feedback.hidden = true; }, 1500);
  }

  function updateRangeFill(slider: HTMLInputElement) {
    slider.style.setProperty('--range-fill', slider.disabled && slider === seekSlider ? '0%' : rangeFill(slider.valueAsNumber, Number(slider.min), Number(slider.max)));
  }
  function updateControls(): void {
    if (!leftRail || !rightRail) return;

    if (!activeMedia) {
      seekSlider?.style.setProperty("--range-fill", "0%");
      setControlsEnabled(false);
      refreshIdlePlay();
      return;
    }

    setControlsEnabled(true);

    const current = playback.time;
    const info = getSeekInfo(activeMedia);

    const formattedCur = formatTime(current);
    if (currentLabel && cache.currentTimeStr !== formattedCur) {
      cache.currentTimeStr = formattedCur;
      currentLabel.textContent = formattedCur;
    }

    const durationNum = playback.duration;

    const formattedDur = durationNum > 0 ? formatTime(durationNum) : "--:--";
    if (durationLabel && cache.durationStr !== formattedDur) {
      cache.durationStr = formattedDur;
      durationLabel.textContent = formattedDur;
    }

    if (seekSlider) {
      if (info.seekable) {
        if (seekSlider.disabled) seekSlider.disabled = false;
        seekSlider.min = String(info.start);
        seekSlider.max = String(info.end);

        if (!sliderDragging) {
          seekSlider.value = String(clamp(current, info.start, info.end));
        }
      } else if (!seekSlider.disabled) {
        seekSlider.disabled = true;
      }
      updateRangeFill(seekSlider);
    }

    const isPaused = playback.paused;
    const loading = !!switchAttempt || playback.loading;
    playButton?.setAttribute('aria-busy', String(loading));
    playButton?.classList.toggle('cgpt-ra-buffering', loading);
    if (playButton) {
      playButton.dataset.defaultTitle ||= playButton.title;
      playButton.title = loading ? recoveryCopy().pending : playButton.dataset.defaultTitle;
      playButton.setAttribute('aria-label', playButton.title);
    }
    if (cache.isPaused !== isPaused) {
      cache.isPaused = isPaused;
      setIcon(playButton, isPaused ? "play" : "pause");
    }

    const speed = activeMedia.playbackRate || getSavedSpeed();
    if (cache.speed !== speed) {
      cache.speed = speed;
      if (speedButton) speedButton.textContent = `${speed}×`;

      speedMenu?.querySelectorAll<HTMLElement>(".cgpt-ra-speed-option").forEach((item) => {
        item.classList.toggle(
          "cgpt-selected",
          Math.abs(parseFloat(item.dataset.speed || "0") - speed) < 0.001,
        );
      });
    }

    const volume = activeMedia.volume;
    const isMuted = activeMedia.muted || volume <= 0;

    if (cache.volume !== volume || cache.isMuted !== isMuted) {
      cache.volume = volume;
      cache.isMuted = isMuted;

      if (volumeSlider) { volumeSlider.value = String(isMuted ? 0 : volume); updateRangeFill(volumeSlider); }
      if (volumeLabel) volumeLabel.textContent = `${Math.round((isMuted ? 0 : volume) * 100)}%`;

      const volumeButton = rightRail.querySelector<HTMLElement>(".cgpt-ra-volume-btn");
      if (volumeButton) {
        volumeButton.title = `${getI18n().content.tooltips.volume} · ${Math.round((isMuted ? 0 : volume) * 100)}%`;
        volumeButton.setAttribute('aria-label', volumeButton.title);
      }
      if (isMuted) {
        setIcon(volumeButton, "volume-x");
      } else if (volume < 0.5) {
        setIcon(volumeButton, "volume-1");
      } else {
        setIcon(volumeButton, "volume-2");
      }
    }
  }

  // ---------------------------------------------------------------------
  // Download Audio
  // ---------------------------------------------------------------------

  function extensionFor(mime: string, url = ""): string {
    const type = String(mime || "").toLowerCase();

    if (type.includes("mpeg")) return "mp3";
    if (type.includes("aac")) return "aac";
    if (type.includes("mp4") || type.includes("m4a"))
      return "m4a";
    if (type.includes("wav")) return "wav";
    if (type.includes("ogg") || type.includes("opus")) return "ogg";
    if (type.includes("webm")) return "webm";

    const match = String(url).match(
      /\.(mp3|m4a|aac|wav|ogg|opus|webm)(?:$|\?)/i,
    );
    return match ? match[1].toLowerCase() : "mp3";
  }

  async function resolveDownloadBlob(): Promise<{ blob: Blob; mime: string; url: string }> {
    const blob = await playback.blob();
    return { blob, mime: blob.type, url: activeMedia?.currentSrc || activeMedia?.src || '' };
  }

  async function downloadCurrentAudio(): Promise<void> {
    if (!activeMedia || !downloadButton) return;

    showStatus(recoveryCopy().downloading);
    downloadButton.setAttribute("disabled", "true");
    downloadButton.classList.add("cgpt-ra-download-busy");
    setIcon(downloadButton, "loader-circle");

    try {
      const { blob, mime, url } = await resolveDownloadBlob();

      const ext = extensionFor(mime || blob.type, url);
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const filename = `chatgpt-read-aloud-${timestamp}.${ext}`;

      const objectURL = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectURL;
      link.download = filename;
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(objectURL), 5000);

      log("Downloaded audio:", filename, blob.size, mime);
    } catch (error) {
      warn("Download failed:", error);
      showStatus(recoveryCopy().downloadError, true);
    } finally {
      downloadButton.classList.remove("cgpt-ra-download-busy");
      downloadButton.removeAttribute("disabled");
      setIcon(downloadButton, "download");
    }
  }

  // ---------------------------------------------------------------------
  // Shortcuts
  // ---------------------------------------------------------------------

  window.addEventListener(
    "keydown",
    (event: KeyboardEvent) => {
      const settings = getSavedSettings();
      if (settings.enableShortcuts === false) return;

      const target = event.target instanceof HTMLElement ? event.target : null;

      if (
        target?.matches("input, textarea, select, [contenteditable='true']") ||
        target?.isContentEditable ||
        target?.closest("button, a, input, textarea, select, [role='button']")
      ) {
        return;
      }

      const action = playbackAction(event);
      if (!action || Object.values(commandBindings).some(binding => binding && matchesShortcut(event, binding))) return;
      if (!activeMedia && (action !== 'play' || !idlePlayTarget(observeResponses()))) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'play') { event.stopImmediatePropagation(); if (event.repeat) return; }
      const names = { play: 'play-pause', back: 'seek-back', forward: 'seek-forward', slower: 'speed-decrease', faster: 'speed-increase' } as const;
      dispatchAction(names[action]);
    },
    true,
  );

  function toggleCollapsed(): void {
    const expanded = !cache.isCollapsed;
    userForcedExpand = !expanded; userForcedCollapsed = expanded; scheduleLayoutSync();
  }
  function selectionId(response: HTMLElement) {
    return response.querySelector<HTMLElement>('[data-chatgpt-selection-message-id]')?.dataset.chatgptSelectionMessageId || response.dataset.messageId;
  }
  async function regenerateAudio(): Promise<void> {
    const id = responseLifecycle.messageId, path = location.pathname;
    const findResponse = () => observeResponses().find(row => responseKey(row.element) === id)?.element;
    const target = findResponse();
    if (!id || !target || path !== conversationPath || !pageAllowsPlayer()) {
      showStatus(recoveryCopy().nativeHelp, true); return;
    }
    if (target.matches('[data-chatgpt-assistant-response]')) {
      const message = selectionId(target);
      if (!message || !/\/c\/[^/]+\/?$/.test(path)) { showStatus(recoveryCopy().nativeHelp, true); return; }
      // ChatGPT caches speech in document memory. Let it issue its own authenticated
      // request in a clean document. Preserve unsent work unless the user agrees.
      if (!window.confirm(nextCopy(settingsCache?.language).reloadAudio)) return;
      try { sessionStorage.setItem(retryKey, JSON.stringify({path, turn:target.closest<HTMLElement>('[data-turn-key]')?.dataset.turnKey || id, message, expires:Date.now()+60000})); }
      catch { showStatus(recoveryCopy().savedError, true); return; }
      location.reload(); return;
    }
    const intent = ++retryIntent;
    playback.dispose();
    const generation = playback.sessionId;
    activeMedia = null;
    blobURLMap.clear(); blobURLBytes = 0; streamingAudio.clearExcept();
    updateControls(); broadcastLiveAudioState(true);
    showStatus(recoveryCopy().pending);
    // Let native pause handlers restore Read Aloud. The turn and button may both be replaced.
    const deadline = performance.now() + 2500;
    do {
      await new Promise(resolve => setTimeout(resolve, 50));
      if (intent !== retryIntent || path !== location.pathname || generation !== playback.sessionId) return;
      const response = findResponse();
      const read = response && readControl(response);
      if (response && read && !read.disabled && read.getAttribute('aria-disabled') !== 'true' && pageAllowsPlayer()) {
        responseLifecycle.manual(response);
        restartingReadControl = true;
        try { read.click(); } finally { restartingReadControl = false; }
        window.setTimeout(() => {
          if (intent === retryIntent && generation === playback.sessionId && path === location.pathname) showStatus(recoveryCopy().nativeHelp, true);
        }, 15000);
        return;
      }
    } while (performance.now() < deadline);
    showStatus(recoveryCopy().nativeHelp, true);
  }
  function dispatchAction(command: PlayerCommand): void {
    if (command === 'toggle-dictation' && standalone) { void toggleDictation().then(result => { if (!result.ok) showStatus(nextCopy(settingsCache?.language).dictationUnavailable, true); }); return; }
    const step = getSavedSettings().tapSeekSeconds || CONFIG.tapSeekSeconds;
    if (command === 'toggle-collapse') return toggleCollapsed();
    if (command === 'reset-layout') { void playerLayout?.reset(); return; }
    if (command === 'open-help') {
      userForcedExpand = true; userForcedCollapsed = false;
      // Compact docks hide Help inside the overflow menu; reveal both ancestors.
      rightRail?.querySelectorAll('.cgpt-ra-extras, .cgpt-ra-help-wrap').forEach(el => el.classList.add('cgpt-open'));
      scheduleLayoutSync(); return;
    }
    if (command === 'open-settings') { window.postMessage({ source: 'chatgpt-audio-controls-settings-bridge', type: 'CGPT_RA_OPEN_SETTINGS' }, '*'); if (standalone) openStandaloneSettings(settingsCache || DEFAULT_SETTINGS, value => { settingsCache = value; syncResponses(); readyToast.clear(); applyI18nLabels(); scheduleLayoutSync(); }); return; }
    if (command === 'stop-audio') { clearSwitch('restore'); retryIntent++; playback.stop(); syncResponses(); return; }
    if (command === 'play-pause') return togglePlayback();
    if (!activeMedia) return;
    if (command === 'regenerate-audio') { void regenerateAudio(); return; }
    if (command === 'seek-back') seekRelative(-step);
    if (command === 'seek-forward') seekRelative(step);
    if (command === 'speed-decrease') changeSpeed(-1);
    if (command === 'speed-increase') changeSpeed(1);
    if (command === 'speed-reset') setSpeed(1);
    if (command === 'volume-increase') setVolume(clamp(activeMedia.volume + .05, 0, 1));
    if (command === 'volume-decrease') setVolume(clamp(activeMedia.volume - .05, 0, 1));
    if (command === 'toggle-mute') { activeMedia.muted = !activeMedia.muted; updateControls(); }
    if (command === 'download-audio') void downloadCurrentAudio();
  }

  function changeSpeed(direction: number): void {
    const current = activeMedia?.playbackRate || getSavedSpeed();

    let closestIndex = 0;
    let closestDistance = Infinity;

    CONFIG.speeds.forEach((speed, index) => {
      const distance = Math.abs(speed - current);

      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });

    const next = clamp(closestIndex + direction, 0, CONFIG.speeds.length - 1);
    setSpeed(CONFIG.speeds[next]);
  }

  // ---------------------------------------------------------------------
  // DOM Observer & Poller (Zero Thrashing, Immediate Theme Sync)
  // ---------------------------------------------------------------------

  function scanDOMForPlayingMedia(): void {
    document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((media) => {
      if (!media.paused && !media.ended && !playback.isOwned(media) && isReadAloudMedia(media)) {
        if (switchAttempt) return;
        if (isCancelledStart(media)) { playback.recoverDisplacedHost(media); media.pause(); return; }
        attachMedia(media, "DOM fallback");
      }
    });
  }

  let observerTimeout: number | null = null;
  let themeTimeout: number | null = null;

  function scheduleThemeSync(): void {
    if (themeTimeout) return;

    themeTimeout = window.setTimeout(() => {
      themeTimeout = null;
      detectAndCacheChatGPTTheme();
    }, 250);
  }

  const themeObserver = new MutationObserver(scheduleThemeSync);
  let observedThemeElements: HTMLElement[] = [];
  function bindThemeObservers(): void {
    const elements = activeThemeElements();
    if (elements.length === observedThemeElements.length && elements.every((el, i) => el === observedThemeElements[i])) return;
    themeObserver.disconnect(); observedThemeElements = elements;
    for (const el of elements) themeObserver.observe(el, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-chat-theme', 'style'] });
  }

  function startObserver(): void {
    syncResponses();
    // Watch replacement composers and modal visibility, but avoid noisy
    // class/style changes from hover, focus and player animation.
    const observer = new MutationObserver(() => {
      if (observerTimeout) return;
      observerTimeout = window.setTimeout(() => {
        observerTimeout = null;
        syncResponses();
        bindThemeObservers();
        scheduleThemeSync();
        scheduleLayoutSync();
      }, 500);
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'aria-modal', 'aria-hidden', 'disabled', 'aria-disabled', 'aria-label', 'aria-pressed', 'data-message-id', 'data-is-streaming', 'data-talvt-turn-state', 'data-final-response', 'data-turn-key'],
    });

    const resetResponse = () => {
      clearSwitch();
      cancelledSwitchSession = null;
      cancelledRequests.clear();
      responseLifecycle.reset();
      if (wordExperiment) { wordPlayer?.cancel(); wordResponse = null; wordIntent = null; }
      syncResponses();
    };
    window.addEventListener('popstate', () => {
      if (location.pathname !== conversationPath && !responseLifecycle.adoptsConversation(location.pathname)) resetResponse();
      else syncResponses();
      scheduleLayoutSync();
    });
    window.addEventListener('hashchange', scheduleLayoutSync);
    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method];
      history[method] = function (...args: Parameters<History[typeof method]>) {
        const previous = location.pathname;
        const result = original.apply(this, args);
        if (previous !== location.pathname) {
          retryIntent++;
          if (responseLifecycle.adoptsConversation(location.pathname)) {
            conversationPath = location.pathname;
            syncResponses();
          } else resetResponse();
        }
        scheduleLayoutSync();
        return result;
      };
    }

    bindThemeObservers();
    window.addEventListener('focus', () => { scheduleThemeSync(); syncResponses(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { bindThemeObservers(); scheduleThemeSync(); } });

    window.addEventListener("resize", scheduleLayoutSync, { passive: true });
    window.visualViewport?.addEventListener('resize', scheduleLayoutSync, { passive: true });
    window.visualViewport?.addEventListener('scroll', scheduleLayoutSync, { passive: true });
    window.addEventListener("scroll", scheduleLayoutSync, { passive: true });

    window.setInterval(() => {
      scanDOMForPlayingMedia();
      scheduleThemeSync();
      scheduleLayoutSync();
    }, 5000);
  }

  // ---------------------------------------------------------------------
  // Init
  // ---------------------------------------------------------------------

  function installEarlyHooks(): void {
    installStreamingInterceptor();
    installObjectURLInterceptor();
    installFetchInterceptor();
    installXHRInterceptor();
    installMediaInterceptor();
  }

  function initUI(): void {
    if (!document.body) {
      requestAnimationFrame(initUI);
      return;
    }

    installSettingsBridge();
    buildUI();
    startObserver();

    log("ChatGPT Audio Controls Extension Ready");
  }

  installEarlyHooks();
  // Capture audio from document_start, but don't insert UI into a partial body.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI, { once: true });
  } else {
    initUI();
  }
})();
