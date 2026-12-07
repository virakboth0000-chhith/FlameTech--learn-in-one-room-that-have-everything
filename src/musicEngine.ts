// musicEngine.ts
//
// Owns the ACTUAL YouTube player. This module is imported once by App.tsx and
// lives for the whole lifetime of the app — it is never inside the disposable
// per-page <iframe>, so navigating between pages no longer kills playback.
//
// The track *library* (the user's saved songs) is still just plain data in
// localStorage (key: yt_music_library), same as before — playlist.html still
// reads/writes it directly for the "add / remove song" UI. This engine only
// owns *playback state* (what's currently loaded, playing, volume, etc.) and
// reads the library by index when it needs to actually load a video.

export type Track = {
  dur?: number;
  videoId: string;
  title: string;
  channel?: string;
  thumb: string;
};

export type EngineState = {
  currentIdx: number;
  isPlaying: boolean;
  isShuffle: boolean;
  isLoop: boolean;
  volume: number;
  currentTime: number;
  duration: number;
  totalTracks: number;
  track: Track | null;
  notice: string | null;
  /** Songs the user queued ("Play next" / "Add to queue"), played before the rest of the context. */
  queue: Track[];
  /** videoIds of the list currently being played (a playlist), or null = whole library. */
  contextIds: string[] | null;
  /** Last context song that played; sequential playback resumes after it. */
  contextCursor: string | null;
};

const LIBRARY_KEY = 'yt_music_library';

function readLibrary(): Track[] {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    return raw ? (JSON.parse(raw) as Track[]) : [];
  } catch {
    return [];
  }
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    musicEngine?: MusicEngine;
  }
}

class MusicEngine {
  private player: any = null;
  private ready = false;
  private targetId = '';
  private progressTimer: number | null = null;
  private listeners = new Set<(state: EngineState) => void>();

  private state: EngineState = {
    currentIdx: -1,
    isPlaying: false,
    isShuffle: false,
    isLoop: false,
    volume: 80,
    currentTime: 0,
    duration: 0,
    totalTracks: 0,
    track: null,
    notice: null,
    queue: [],
    contextIds: null,
    contextCursor: null,
  };

  private userQueue: string[] = [];

  init(targetId: string) {
    if (this.targetId) return; // already initialized once
    this.targetId = targetId;
    this.state.totalTracks = readLibrary().length;
    this.loadYouTubeApi();
  }

  getState(): EngineState {
    const lib = readLibrary();
    const queue: Track[] = [];
    for (const id of this.userQueue) {
      const t = lib.find((x) => x.videoId === id);
      if (t) queue.push(t);
    }
    return { ...this.state, queue, contextIds: this.state.contextIds ? [...this.state.contextIds] : null };
  }

  /** Index (in the library) of the next song to play, or -1 when nothing is left. */
  private pickNext(): number {
    const lib = readLibrary();
    while (this.userQueue.length) {
      const id = this.userQueue.shift() as string;
      const i = lib.findIndex((t) => t.videoId === id);
      if (i >= 0) return i;
    }
    const pool = this.pool(lib);
    if (pool.length === 0) return -1;
    const curId = this.state.track?.videoId;
    if (this.state.isShuffle) {
      if (pool.length < 2) return -1;
      let id: string;
      do {
        id = pool[Math.floor(Math.random() * pool.length)];
      } while (id === curId);
      return lib.findIndex((t) => t.videoId === id);
    }
    const base = this.state.contextCursor ?? curId;
    const pos = base ? pool.indexOf(base) : -1;
    const nextId = pos >= 0 ? pool[pos + 1] : pool[0];
    return nextId ? lib.findIndex((t) => t.videoId === nextId) : -1;
  }

  /** The videoIds that "next/previous" move through (context if set, else the library). */
  private pool(lib: Track[] = readLibrary()): string[] {
    const ids = lib.map((t) => t.videoId);
    if (!this.state.contextIds) return ids;
    return this.state.contextIds.filter((id) => ids.includes(id));
  }

  private pruneToLibrary() {
    const ids = new Set(readLibrary().map((t) => t.videoId));
    this.userQueue = this.userQueue.filter((id) => ids.has(id));
    if (this.state.contextIds) {
      this.state.contextIds = this.state.contextIds.filter((id) => ids.has(id));
    }
  }

  /** Play `ids` in order (or shuffled) as the active list, starting at `startId`. */
  playContext(ids: string[], startId?: string, shuffle?: boolean) {
    const lib = readLibrary();
    const valid = ids.filter((id) => lib.some((t) => t.videoId === id));
    if (valid.length === 0) return;
    this.state.contextIds = valid;
    if (typeof shuffle === 'boolean') this.state.isShuffle = shuffle;
    const first =
      startId && valid.includes(startId)
        ? startId
        : this.state.isShuffle
          ? valid[Math.floor(Math.random() * valid.length)]
          : valid[0];
    this.playTrack(lib.findIndex((t) => t.videoId === first));
  }

  /** Put a song at the front of the queue (plays right after the current one). */
  playNext(videoId: string) {
    this.userQueue = this.userQueue.filter((id) => id !== videoId);
    this.userQueue.unshift(videoId);
    this.emit();
  }

  /** Add a song to the end of the queue. */
  enqueue(videoId: string) {
    this.userQueue = this.userQueue.filter((id) => id !== videoId);
    this.userQueue.push(videoId);
    this.emit();
  }

  dequeue(position: number) {
    if (position < 0 || position >= this.userQueue.length) return;
    this.userQueue.splice(position, 1);
    this.emit();
  }

  clearQueue() {
    this.userQueue = [];
    this.emit();
  }

  /** Play a queued song right now (and drop it from the queue). */
  playFromQueue(position: number) {
    const id = this.userQueue[position];
    if (!id) return;
    this.userQueue.splice(position, 1);
    const i = readLibrary().findIndex((t) => t.videoId === id);
    if (i >= 0) this.playTrack(i, true);
  }

  subscribe(fn: (state: EngineState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  private loadYouTubeApi() {
    if (window.YT && window.YT.Player) {
      this.createPlayer();
      return;
    }
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      this.createPlayer();
    };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(s);
    }
  }

  private createPlayer() {
    const YT = window.YT;
    this.player = new YT.Player(this.targetId, {
      height: '0',
      width: '0',
      playerVars: { autoplay: 0, controls: 0, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => {
          this.ready = true;
          try {
            this.player.setVolume(this.state.volume);
          } catch {
            /* ignore */
          }
        },
        onStateChange: (e: any) => {
          const S = YT.PlayerState;
          if (e.data === S.PLAYING) {
            this.state.isPlaying = true;
            this.startProgress();
          } else if (e.data === S.PAUSED) {
            this.state.isPlaying = false;
          } else if (e.data === S.ENDED) {
            this.onTrackEnd();
          }
          this.emit();
        },
        onError: (e: any) => {
          this.handleError(e);
        },
      },
    });
  }

  private handleError(e: any) {
  const code = e?.data;
  const track = this.state.track;
  const name = track?.title ? `"${track.title}"` : 'This track';

  if (code === 101 || code === 150) {
    this.state.notice = `${name} can't be played here — the owner has disabled it outside YouTube. Skipping…`;
  } else if (code === 100) {
    this.state.notice = `${name} is unavailable or private. Skipping…`;
  } else if (code === 2) {
    this.state.notice = `${name} has an invalid video link. Skipping…`;
  } else {
    this.state.notice = `${name} couldn't be played. Skipping…`;
  }

  this.state.isPlaying = false;
  this.emit();

  window.setTimeout(() => {
    const i = this.pickNext();
    if (i >= 0) {
      this.playTrack(i, true);
    } else {
      this.state.isPlaying = false;
      this.emit();
    }
  }, 1200);
}

  private startProgress() {
    if (this.progressTimer) window.clearInterval(this.progressTimer);
    this.progressTimer = window.setInterval(() => {
      if (!this.player || !this.player.getCurrentTime) return;
      try {
        this.state.currentTime = this.player.getCurrentTime() || 0;
        this.state.duration = this.player.getDuration() || 0;
      } catch {
        /* ignore */
      }
      this.emit();
    }, 1000);
  }

  private onTrackEnd() {
    if (this.state.isLoop) {
      try {
        this.player?.playVideo();
      } catch {
        /* ignore */
      }
      return;
    }
    const i = this.pickNext();
    if (i >= 0) {
      this.playTrack(i, true);
    } else {
      this.state.isPlaying = false;
      this.emit();
    }
  }

  /** `keepCursor` is true when the song came from the queue, so the list resumes where it left off. */
  playTrack(idx: number, keepCursor = false) {
    const lib = readLibrary();
    if (idx < 0 || idx >= lib.length) return;
    if (!keepCursor) {
      const id = lib[idx].videoId;
      // Picking a song outside the active list drops back to the whole library.
      if (this.state.contextIds && !this.state.contextIds.includes(id)) this.state.contextIds = null;
      this.state.contextCursor = id;
    }

    this.state.currentIdx = idx;
    this.state.totalTracks = lib.length;
    this.state.track = lib[idx];
    this.state.isPlaying = true;
    this.state.currentTime = 0;
    this.state.duration = 0;
    this.state.notice = null;

    this.emit();
    this.loadYouTube(lib[idx].videoId);
  }

  private loadYouTube(videoId: string) {
    const tryLoad = () => {
      if (!this.player || !this.ready) {
        setTimeout(tryLoad, 150);
        return;
      }
      try {
        this.player.loadVideoById(videoId);
        this.player.setVolume(this.state.volume);
        this.player.playVideo();
      } catch {
        /* ignore */
      }
    };
    tryLoad();
  }

  togglePlay() {
    if (this.state.currentIdx < 0) {
      const lib = readLibrary();
      if (lib.length > 0) this.playTrack(0);
      return;
    }
    if (!this.player) return;
    try {
      if (this.state.isPlaying) {
        this.player.pauseVideo();
        this.state.isPlaying = false;
      } else {
        this.player.playVideo();
        this.state.isPlaying = true;
        this.verifyPlaying();
      }
      this.emit();
    } catch {
      /* ignore */
    }
  }

  /**
   * If YouTube doesn't actually start after play, reload the video once at the
   * same position; if that fails too, tell the user instead of staying silent.
   */
  private verifyPlaying() {
    const PLAYING = 1;
    const id = this.state.track?.videoId;
    window.setTimeout(() => {
      try {
        if (!id || this.state.track?.videoId !== id || !this.state.isPlaying) return;
        if (this.player.getPlayerState() === PLAYING) return;
        this.player.loadVideoById(id, this.state.currentTime || 0);
        this.player.playVideo();
      } catch {
        return;
      }
      window.setTimeout(() => {
        try {
          if (this.state.track?.videoId !== id || !this.state.isPlaying) return;
          if (this.player.getPlayerState() === PLAYING) return;
          this.state.isPlaying = false;
          this.state.notice =
            'YouTube won\u2019t play this song here (the owner may have blocked it, or your browser blocked sound). Try another upload.';
          this.emit();
        } catch {
          /* ignore */
        }
      }, 2500);
    }, 1500);
  }

  next() {
    const i = this.pickNext();
    if (i >= 0) this.playTrack(i, true);
    else this.emit();
  }

  prev() {
    // Like most players: a few seconds in, "previous" restarts the song first.
    if (this.state.currentTime > 3 && this.player) {
      try {
        this.player.seekTo(0, true);
        this.state.currentTime = 0;
        this.emit();
        return;
      } catch {
        /* ignore */
      }
    }
    const lib = readLibrary();
    const pool = this.pool(lib);
    const base = this.state.contextCursor ?? this.state.track?.videoId;
    const pos = base ? pool.indexOf(base) : -1;
    if (pos > 0) {
      const i = lib.findIndex((t) => t.videoId === pool[pos - 1]);
      if (i >= 0) this.playTrack(i);
    }
  }

  toggleShuffle() {
    this.state.isShuffle = !this.state.isShuffle;
    this.emit();
  }

  toggleLoop() {
    this.state.isLoop = !this.state.isLoop;
    this.emit();
  }

  seekToPercent(pct: number) {
    if (!this.player) return;
    try {
      const dur = this.player.getDuration() || 0;
      this.player.seekTo((pct / 100) * dur, true);
      this.state.currentTime = (pct / 100) * dur;
      this.emit();
    } catch {
      /* ignore */
    }
  }

  setVolume(vol: number) {
    this.state.volume = vol;
    try {
      this.player?.setVolume(vol);
    } catch {
      /* ignore */
    }
    this.emit();
  }

  /** Called after the user adds a song from the library UI. */
  syncLibrary() {
    this.pruneToLibrary();
    this.state.totalTracks = readLibrary().length;
    this.emit();
  }

  /** Called after the user removes track `idx` (pre-splice index) from the library UI. */
  removeTrack(idx: number) {
    if (idx === this.state.currentIdx) {
      try {
        this.player?.stopVideo();
      } catch {
        /* ignore */
      }
      this.state.currentIdx = -1;
      this.state.isPlaying = false;
      this.state.track = null;
    } else if (idx < this.state.currentIdx) {
      this.state.currentIdx -= 1;
    }
    this.pruneToLibrary();
    this.state.totalTracks = readLibrary().length;
    this.emit();
  }

  dismissNotice() {
    // no-op hook reserved for future use (e.g. mini-player "X" button telemetry)
  }
}

export const musicEngine = new MusicEngine();

// playlist.html runs inside a same-origin srcDoc <iframe> rendered by App.tsx.
// Same-origin iframes can reach straight into the parent window's globals, so
// its script just calls `window.parent.musicEngine.xxx()` directly — no
// postMessage plumbing needed, and (crucially) this object lives in the
// persistent top-level document, so it survives the iframe being swapped out
// whenever the user navigates to a different page.
if (typeof window !== 'undefined') {
  window.musicEngine = musicEngine;
}
