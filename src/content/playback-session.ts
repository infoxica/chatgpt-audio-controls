import type { ListeningActivity } from './listening-use';
// A native pause can destroy ChatGPT's audio element. Own the paused session
// before dispatching that event; never reuse a payload from another response.
export class PlaybackSession {
  media: HTMLMediaElement | null = null;
  private host: HTMLMediaElement | null = null;
  private owned: HTMLAudioElement | null = null;
  private source = '';
  private objectURL = '';
  private generation = 0;
  private pending: Promise<void> | null = null;
  private payload: Promise<Blob> | null = null;
  private controller: AbortController | null = null;
  private wantsPlay = false;
  private savedTime = 0;
  private savedDuration = 0;
  private payloadDuration = 0;
  private ready = false;
  private advancing = false;
  private playAnchor = 0;
  private playTimer: ReturnType<typeof setTimeout> | undefined;
  private playAttempt = 0;
  private stopped = false;
  private candidate: HTMLMediaElement | null = null;

  constructor(
    private retain: (source: string, signal: AbortSignal) => Promise<Blob>,
    private changed: (media: HTMLMediaElement | null) => void,
    private failed: () => void,
    private retained: (ready: boolean) => void = () => {},
    private activity: (activity: ListeningActivity) => void = () => {},
  ) {}

  private report(event: ListeningActivity['event'], media = this.media): void {
    // Observers must never interfere with playback or recovery.
    try { this.activity({ session: this.generation, event, position: this.time, duration: this.duration, rate: media?.playbackRate || 1, advancing: Boolean(media && !media.paused && !media.ended && !media.seeking && media.readyState >= 2), now: performance.now() }); } catch {}
  }

  isOwned(media: HTMLMediaElement): boolean { return media === this.owned; }
  get url(): string { return this.source; }
  get time(): number { return this.stopped ? 0 : this.owned && !this.ready ? this.savedTime : this.media?.currentTime || 0; }
  get duration(): number {
    const value = this.media?.duration;
    if (Number.isFinite(value) && value! > 0) this.savedDuration = value!;
    return this.payloadDuration || this.savedDuration;
  }
  get sessionId(): number { return this.generation; }
  get isStopped(): boolean { return this.stopped; }
  get loading(): boolean { return this.wantsPlay && (!this.advancing || Boolean(this.pending)); }
  get playing(): boolean { return this.advancing && Boolean(this.media && !this.media.paused && !this.media.ended); }
  get paused(): boolean { return !this.wantsPlay; }

  attach(media: HTMLMediaElement, explicitNativePlay = false): void {
    if (this.isOwned(media)) return;
    // currentSrc may still identify the previous response until resource selection.
    const source = media.src || media.currentSrc;
    if (this.stopped && this.host === media && (!source || this.source === source)) {
      if (!explicitNativePlay || !source) { media.pause(); return; }
      media.currentTime = 0;
    }
    if (this.host === media && this.source === source && !this.owned && !this.stopped) return;
    this.dispose(media);
    this.host = this.media = media;
    this.source = source;
    this.wantsPlay = true;
    this.report('start');
    this.controller = new AbortController();
    this.watch(media);
    this.payload = this.retain(source, this.controller.signal);
    // Retention failure is surfaced when recovery/download actually needs it.
    const generation = this.generation;
    void this.payload.then(blob => {
      if (generation === this.generation && !this.controller?.signal.aborted && blob.size > 0) {
        this.retained(true);
        if (!this.duration) this.measureDuration(blob, generation);
      }
    }).catch(() => {});
  }

  private measureDuration(blob: Blob, generation: number): void {
    // Read metadata from the already retained bytes without pausing, replacing
    // or playing the host. Streaming MediaSource duration can remain Infinity.
    const signal = this.controller!.signal;
    const probe = new Audio();
    probe.preload = 'metadata';
    const url = URL.createObjectURL(blob);
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', cleanup);
      probe.removeEventListener('loadedmetadata', loaded);
      probe.removeEventListener('durationchange', loaded);
      probe.removeEventListener('error', cleanup);
      probe.removeAttribute('src'); probe.load(); URL.revokeObjectURL(url);
    };
    const loaded = () => {
      if (generation !== this.generation || signal.aborted) { cleanup(); return; }
      if (!Number.isFinite(probe.duration) || probe.duration <= 0) return;
      this.payloadDuration = probe.duration;
      cleanup();
      this.changed(this.media);
    };
    const timer = setTimeout(cleanup, 15000);
    signal.addEventListener('abort', cleanup, { once: true });
    probe.addEventListener('loadedmetadata', loaded);
    probe.addEventListener('durationchange', loaded);
    probe.addEventListener('error', cleanup, { once: true });
    try { probe.src = url; probe.load(); } catch { cleanup(); }
  }

  private watch(media: HTMLMediaElement): void {
    const generation = this.generation;
    const current = () => generation === this.generation && media === this.media;
    const signal = this.controller?.signal;
    for (const name of ['play', 'playing', 'pause', 'ended', 'waiting', 'timeupdate', 'seeking', 'seeked', 'ratechange']) {
      media.addEventListener(name, () => {
        if (!current()) {
          if (generation === this.generation && this.stopped && media === this.host && media !== this.candidate && !media.paused) media.pause();
          return;
        }
        if (this.stopped) {
          if (!media.paused) media.pause();
          return;
        }
        this.report(name === 'timeupdate' ? 'progress' : name === 'pause' ? 'pause' : name === 'ended' ? 'ended' : name === 'seeking' ? 'seek' : 'boundary', media);
        if (['playing', 'seeking', 'seeked', 'ratechange'].includes(name)) return;
        if (name === 'play' || name === 'waiting') {
          if (media.paused) return;
          this.advancing = false;
          this.playAnchor = media.currentTime;
          this.wantsPlay = true;
        } else if (name === 'pause' || name === 'ended') {
          // A queued pause event may arrive after another play() request.
          if (media.paused) this.wantsPlay = this.advancing = false;
        } else if (!media.paused && media.currentTime > this.playAnchor) {
          this.advancing = true;
          this.savedTime = media.currentTime;
          clearTimeout(this.playTimer);
        }
        this.changed(media);
      }, { signal });
    }
  }

  async blob(): Promise<Blob> {
    if (!this.payload) throw new Error('No active audio source');
    return this.payload;
  }

  seek(time: number): void {
    this.report('seek');
    this.savedTime = time;
    if (this.media && (!this.owned || this.ready)) {
      this.media.currentTime = time;
      // Measure playback progress from the seek destination, not the old position.
      this.playAnchor = this.media.currentTime;
    }
    this.report('boundary');
  }

  toggle(): void {
    if (!this.media) return;
    if (this.stopped) this.seek(0);
    this.stopped = false;
    const attempt = ++this.playAttempt;
    if (this.owned) {
      this.wantsPlay = !this.wantsPlay;
      if (!this.wantsPlay) { this.advancing = false; clearTimeout(this.playTimer); this.media.pause(); }
      else if (!this.pending) {
        if (!this.ready) this.prepare();
        else this.playOwned();
      }
      return;
    }
    if (!this.wantsPlay) {
      this.wantsPlay = true;
      const generation = this.generation;
      void this.media.play().catch(() => {
        if (generation === this.generation && attempt === this.playAttempt) {
          this.wantsPlay = false; this.failed(); this.changed(this.media);
        }
      });
      return;
    }
    this.takeOwnership();
  }

  pauseForSwitch(): void {
    // Even a natively paused host can be reused for the next response.
    if (!this.owned) this.takeOwnership();
    else if (this.wantsPlay) this.toggle();
  }

  async trySwitch(media: HTMLMediaElement, play: () => Promise<void>, signal: AbortSignal): Promise<void> {
    const source = media.src || media.currentSrc;
    const cancel = () => {
      if (this.candidate === media) {
        this.candidate = null;
        media.pause();
      }
    };
    this.candidate = media;
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await play();
      const sameSource = (media.src || media.currentSrc) === source;
      if (signal.aborted && !media.paused && this.candidate !== media && this.media !== media) media.pause();
      if (signal.aborted || media.paused || media.error || !sameSource) {
        throw new DOMException('Reply playback interrupted', 'AbortError');
      }
    } finally {
      signal.removeEventListener('abort', cancel);
      if (!signal.aborted) this.candidate = null;
    }
  }

  recoverDisplacedHost(media: HTMLMediaElement): void {
    if (this.owned || this.media !== media || this.source === (media.src || media.currentSrc)) return;
    const resume = this.wantsPlay;
    this.takeOwnership(true);
    if (resume) this.toggle();
  }

  private takeOwnership(displaced = false): void {
    const host = this.media;
    if (!host) return;
    this.report('pause');
    if (!displaced) {
      this.savedTime = host.ended ? 0 : host.currentTime || 0;
      if (Number.isFinite(host.duration) && host.duration > 0) this.savedDuration = host.duration;
    }
    const owned = new Audio();
    owned.preload = 'auto';
    owned.playbackRate = host.playbackRate;
    owned.defaultPlaybackRate = host.playbackRate;
    owned.volume = host.volume;
    owned.muted = host.muted;
    this.owned = owned;
    this.media = owned;
    this.wantsPlay = false;
    this.advancing = false;
    this.report('boundary');
    this.watch(owned);
    this.changed(owned);
    // Retain the source and switch active media BEFORE the host's pause handler.
    host.pause();
    this.prepare();
  }

  stop(): void {
    if (!this.media) return;
    // Take ownership before native pause can destroy the host source.
    if (!this.owned) this.takeOwnership();
    this.stopped = true;
    this.playAttempt++;
    this.wantsPlay = this.advancing = false;
    clearTimeout(this.playTimer);
    this.savedTime = this.playAnchor = 0;
    this.report('stop');
    this.media?.pause();
    try { if (this.media && this.ready) this.media.currentTime = 0; } catch {}
    this.changed(this.media);
  }

  private prepare(): void {
    const owned = this.owned;
    if (!owned || this.pending) return;
    const generation = this.generation;
    const signal = this.controller!.signal;
    const current = () => this.generation === generation && this.owned === owned;
    this.pending = (async () => {
      try {
        const blob = await new Promise<Blob>((resolve, reject) => {
          const aborted = () => finish(new Error('Session replaced'));
          const timer = setTimeout(() => finish(new Error('Audio retention timed out')), 60000);
          const finish = (error?: Error, blob?: Blob) => {
            clearTimeout(timer); signal.removeEventListener('abort', aborted);
            error ? reject(error) : resolve(blob!);
          };
          signal.addEventListener('abort', aborted, { once: true });
          void this.blob().then(blob => finish(undefined, blob), error => finish(error));
        });
        if (!current()) return;
        if (this.objectURL) URL.revokeObjectURL(this.objectURL);
        this.objectURL = URL.createObjectURL(blob);
        try {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => finish(new Error('Audio load timed out')), 15000);
            const finish = (error?: Error) => {
              clearTimeout(timer);
              owned.removeEventListener('loadedmetadata', loaded);
              owned.removeEventListener('error', failed);
              signal.removeEventListener('abort', aborted);
              error ? reject(error) : resolve();
            };
            const loaded = () => finish();
            const failed = () => finish(new Error('Audio load failed'));
            const aborted = () => finish(new Error('Session replaced'));
            owned.addEventListener('loadedmetadata', loaded, { once: true });
            owned.addEventListener('error', failed, { once: true });
            signal.addEventListener('abort', aborted, { once: true });
            owned.src = this.objectURL;
            owned.load();
          });
        } catch (error) {
          // Edge Android can stream AAC while its file demuxer rejects the same
          // retained AAC Blob. Reuse the bytes through MSE; never fetch again.
          if (!current() || signal.aborted || typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(blob.type)) throw error;
          await this.loadRetainedStream(owned, blob, signal);
        }
        if (!current()) return;
        owned.currentTime = Math.min(this.savedTime, Number.isFinite(owned.duration) ? owned.duration : this.savedTime);
        this.ready = true;
        if (this.wantsPlay) this.playOwned();
      } catch {
        if (current()) { this.wantsPlay = false; if (!this.stopped) this.failed(); }
      } finally {
        if (current()) { this.pending = null; this.changed(owned); }
      }
    })();
  }

  private async loadRetainedStream(owned: HTMLAudioElement, blob: Blob, signal: AbortSignal): Promise<void> {
    const bytes = await blob.arrayBuffer();
    if (signal.aborted) throw new Error('Session replaced');
    const source = new MediaSource();
    if (this.objectURL) URL.revokeObjectURL(this.objectURL);
    this.objectURL = URL.createObjectURL(source);
    await new Promise<void>((resolve, reject) => {
      let buffer: SourceBuffer | undefined, appended = false, settled = false;
      const timer = setTimeout(() => finish(new Error('Audio stream load timed out')), 15000);
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        source.removeEventListener('sourceopen', open);
        buffer?.removeEventListener('updateend', updated);
        buffer?.removeEventListener('error', failed);
        owned.removeEventListener('loadedmetadata', loaded);
        owned.removeEventListener('error', failed);
        signal.removeEventListener('abort', aborted);
        error ? reject(error) : resolve();
      };
      const loaded = () => { if (appended && owned.readyState >= 1) finish(); };
      const failed = () => finish(new Error('Retained audio stream failed'));
      const aborted = () => finish(new Error('Session replaced'));
      const updated = () => {
        try {
          if (!buffer?.buffered.length) throw new Error('Empty retained audio stream');
          source.duration = buffer.buffered.end(buffer.buffered.length - 1);
          source.endOfStream(); appended = true; loaded();
        } catch { failed(); }
      };
      const open = () => {
        try {
          buffer = source.addSourceBuffer(blob.type);
          buffer.addEventListener('updateend', updated, { once: true });
          buffer.addEventListener('error', failed, { once: true });
          buffer.appendBuffer(bytes);
        } catch { failed(); }
      };
      source.addEventListener('sourceopen', open, { once: true });
      owned.addEventListener('loadedmetadata', loaded);
      owned.addEventListener('error', failed);
      signal.addEventListener('abort', aborted, { once: true });
      owned.src = this.objectURL;
      owned.load();
    });
  }

  private playOwned(): void {
    const owned = this.owned, generation = this.generation, attempt = this.playAttempt;
    if (!owned) return;
    this.advancing = false;
    this.playAnchor = owned.currentTime;
    clearTimeout(this.playTimer);
    this.playTimer = setTimeout(() => {
      if (generation === this.generation && attempt === this.playAttempt && this.wantsPlay && !this.advancing) {
        this.wantsPlay = false;
        owned.pause();
        this.failed();
        this.changed(owned);
      }
    }, 15000);
    void owned.play().catch(() => {
      if (generation === this.generation && attempt === this.playAttempt && this.wantsPlay) {
        clearTimeout(this.playTimer);
        this.wantsPlay = false;
        this.failed();
        this.changed(owned);
      }
    });
  }

  dispose(next?: HTMLMediaElement): void {
    this.report('dispose');
    this.generation++;
    this.retained(false);
    this.playAttempt++;
    clearTimeout(this.playTimer);
    this.controller?.abort();
    this.controller = null;
    const media = this.media;
    this.media = this.host = null;
    if (media && media !== next) media.pause();
    if (this.owned) { this.owned.removeAttribute('src'); this.owned.load(); }
    if (this.objectURL) URL.revokeObjectURL(this.objectURL);
    this.owned = null;
    this.objectURL = this.source = '';
    this.pending = this.payload = null;
    this.ready = this.wantsPlay = this.advancing = false;
    this.stopped = false;
    this.savedTime = this.savedDuration = this.payloadDuration = 0;
  }
}
