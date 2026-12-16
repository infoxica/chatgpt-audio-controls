import type { ListeningActivity } from './listening-use';
import { LOCALES } from '../shared/i18n/core';
export type ResponseObservation = { id: string; element: HTMLElement; streaming: boolean; read: HTMLButtonElement | null };
const readLabels = new Set(Object.values(LOCALES).map(locale => locale.content.tooltips.readAloud.trim().toLowerCase()));
const modernTurn = '[data-turn-key]';
const assistant = '[data-chatgpt-assistant-response]';
export function responseKey(element: HTMLElement | null) {
  return element?.dataset.messageId || element?.closest<HTMLElement>(modernTurn)?.dataset.turnKey || null;
}
export function readControl(element: Element) {
  const turn = element.closest(modernTurn) || element.closest('article, [data-testid^="conversation-turn"]');
  if (!turn) return null;
  return turn.querySelector<HTMLButtonElement>('button[data-testid="voice-play-turn-action-button"]') ||
    Array.from(turn.querySelectorAll<HTMLButtonElement>('.turn-action-controls button[aria-label]')).find(button =>
      readLabels.has(button.getAttribute('aria-label')!.trim().toLowerCase()) && button.getAttribute('aria-pressed') !== 'true') || null;
}
export function responseForReadButton(button: Element) {
  const turn = button.closest(modernTurn) || button.closest('article, [data-testid^="conversation-turn"]');
  const response = turn?.querySelector<HTMLElement>(assistant + ', [data-message-author-role="assistant"]');
  return response && readControl(response) === button ? response : null;
}

export const canRead = (row: ResponseObservation) => !row.streaming && row.element.isConnected &&
    !!row.read && row.read.isConnected && !row.read.disabled && row.read.getAttribute('aria-disabled') !== 'true' &&
    row.read.getAttribute('aria-pressed') !== 'true' && !row.read.closest('[inert], [hidden], [aria-hidden="true"]') &&
    row.read.getClientRects().length > 0;

// A null viewport selects the latest turn, even if an earlier turn is visible.
export function firstPlayTarget(rows: ResponseObservation[], viewport: {top: number; bottom: number} | null) {
  if (!viewport) {
    const last = rows.at(-1);
    return last && canRead(last) ? last : null;
  }
  if (viewport.bottom <= viewport.top) return null;
  let nearest: ResponseObservation | null = null, distance = Infinity;
  const middle = (viewport.top + viewport.bottom) / 2;
  for (const row of rows) {
    const rect = row.element.getBoundingClientRect();
    if (!rect.width || !rect.height || rect.bottom <= viewport.top || rect.top >= viewport.bottom || !canRead(row)) continue;
    const gap = Math.max(rect.top - middle, middle - rect.bottom, 0);
    if (gap <= distance) { nearest = row; distance = gap; }
  }
  return nearest;
}

// Response identities and text stay in this page's memory, never storage.
export class ResponseLifecycle {
  private path = '';
  private enabled = false;
  private initialized = false;
  private seen = new Set<string>();
  // A zero deadline means the turn is still streaming. Its native action
  // toolbar can mount just after the final text.
  private candidates = new Map<string, number>();
  private armedUntil = 0;
  private get armed() { return performance.now() < this.armedUntil; }
  private pending: { element: HTMLElement; deadline: number } | null = null;
  private automaticSession: number | null = null;
  private progressed = false;
  private current: HTMLElement | null = null;
  private requestedId: string | null = null;
  private manualUntil = 0;
  private sessionMessageId: string | null = null;
  constructor(private expand: () => void, private collapse: () => void) {}
  get response() { return this.current?.isConnected ? this.current : null; }
  get messageId() { return this.sessionMessageId; }
  get manualRequested() { return !!this.response && performance.now() < this.manualUntil; }
  get startDeadline() { return this.pending?.deadline ?? this.manualUntil; }
  nativeReplay() {
    if (!this.manualRequested) return;
    this.sessionMessageId = responseKey(this.current);
    this.manualUntil = 0;
  }
  restoreAssociation(id: string | null) {
    this.manualUntil = 0;
    this.current = null;
    this.requestedId = this.sessionMessageId = id;
  }
  isAutomatic(session: number) { return this.automaticSession === session; }
  submitted() { this.candidates.clear(); this.armedUntil = performance.now() + 60000; }
  adoptsConversation(path: string) {
    const home = this.path.replace(/\/(?:new|project)\/?$/, '/').replace(/\/$/, '');
    return this.enabled && !!(this.armed || this.candidates.size || this.pending || this.automaticSession !== null)
      && (home === '' || /^\/g\/[^/]+$/.test(home))
      && /\/c\/[^/]+\/?$/.test(path) && path.replace(/\/c\/[^/]+\/?$/, '') === home;
  }
  manual(element: HTMLElement) {
    this.pending = null;
    this.automaticSession = null;
    this.current = element;
    this.requestedId = responseKey(element);
    if (this.sessionMessageId !== this.requestedId) this.sessionMessageId = null;
    this.manualUntil = performance.now() + 30000;
  }
  interrupted() { this.candidates.clear(); this.armedUntil = 0; this.pending = null; }
  reset() { this.seen.clear(); this.interrupted(); this.current = null; this.requestedId = null; this.manualUntil = 0; this.sessionMessageId = null; this.automaticSession = null; this.initialized = false; }
  scan(path: string, enabled: boolean, foreground: boolean, busy: boolean, responses: ResponseObservation[], now = performance.now()): void {
    if (path !== this.path && !this.adoptsConversation(path)) this.reset();
    this.path = path;
    if (!this.current?.isConnected && this.requestedId) {
      this.current = responses.find(row => responseKey(row.element) === this.requestedId)?.element ?? null;
    }
    if (enabled !== this.enabled) {
      this.interrupted(); this.seen.clear(); this.initialized = false; this.enabled = enabled;
    }
    if (this.pending && now > this.pending.deadline) this.pending = null;
    if (!this.initialized) { for (const r of responses) this.seen.add(r.id); this.initialized = true; return; }
    const latest = responses.at(-1);
    for (const r of responses) {
      if (!this.seen.has(r.id)) {
        this.seen.add(r.id);
        if (r === latest && enabled && foreground && (r.streaming || this.armed)) this.candidates.set(r.id, 0);
      }
      if (!this.candidates.has(r.id) || r.streaming) continue;
      this.armedUntil = 0;
      const deadline = this.candidates.get(r.id) || now + 30000;
      this.candidates.delete(r.id);
      if (r !== latest || !enabled || !foreground || busy || now < this.startDeadline || now > deadline) continue;
      if (!r.read || r.read.disabled || r.read.getAttribute?.('aria-disabled') === 'true') {
        this.candidates.set(r.id, deadline); continue;
      }
      this.pending = { element: r.element, deadline: now + 30000 };
      this.current = r.element;
      this.requestedId = responseKey(r.element);
      r.read.click();
    }
  }
  activity(a: ListeningActivity): void {
    if (a.event === 'stop') this.manualUntil = 0;
    if (a.event === 'dispose') this.sessionMessageId = null;
    if (a.event === 'start') {
      this.automaticSession = this.pending && performance.now() <= this.pending.deadline ? a.session : null;
      if (this.automaticSession === null && performance.now() >= this.manualUntil) {
        this.current = null;
        this.requestedId = null;
      }
      this.sessionMessageId = responseKey(this.current) ?? this.requestedId;
      this.manualUntil = 0;
      this.progressed = false;
      this.pending = null;
      if (this.automaticSession !== null) this.expand();
    }
    if (a.session !== this.automaticSession) return;
    if (a.event === 'progress' && a.advancing) this.progressed = true;
    // Browsers emit pause immediately before ended at the natural endpoint.
    if (a.event === 'stop' || a.event === 'dispose' || a.event === 'seek' || a.event === 'pause' && !(a.duration > 0 && a.position >= a.duration - .01)) this.automaticSession = null;
    if (a.event === 'ended' && this.progressed && a.duration > 0 && Number.isFinite(a.duration) && a.position >= a.duration - .1) {
      this.automaticSession = null; this.collapse();
    }
  }
}

export function observeResponses(root: ParentNode = document): ResponseObservation[] {
  const transcript = Array.from(root.querySelectorAll<HTMLElement>('[data-rail-chat-transcript]'))
    .find(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
  if (transcript?.querySelector(modernTurn)) {
    const rows: ResponseObservation[] = [];
    for (const turn of transcript.querySelectorAll<HTMLElement>(modernTurn)) {
      const element = turn.querySelector<HTMLElement>('[data-chatgpt-assistant-response][data-final-response]') || turn.querySelector<HTMLElement>(assistant);
      const state = turn.querySelector('[data-talvt-turn-state]')?.getAttribute('data-talvt-turn-state');
      if (!turn.dataset.turnKey) continue;
      // The rail adds the user bubble first. Its assistant body and action bar
      // mount separately, sometimes after the turn already says "complete".
      const message = element || turn.querySelector<HTMLElement>('[data-user-message-bubble]');
      if (!message) continue;
      rows.push({ id: turn.dataset.turnKey, element: message,
        streaming: !element || !element.hasAttribute('data-final-response') || (!!state && state !== 'complete'),
        read: element ? readControl(element) : null });
    }
    return rows;
  }
  const generating = !!root.querySelector('[data-testid="stop-button"]');
  const messages = Array.from(root.querySelectorAll<HTMLElement>('[data-message-author-role="assistant"][data-message-id]'));
  return messages.map((element, index) => ({
    id: element.dataset.messageId!, element,
    streaming: (generating && index === messages.length - 1) || !!element.querySelector('.result-streaming, [data-is-streaming="true"]') || element.getAttribute('data-is-streaming') === 'true',
    read: readControl(element),
  }));
}
