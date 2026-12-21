/**
 * Plays the user-supplied dragon roar MP3 (`/assets/aistudio/dragon-studio-epic-dragon-roar-364481_dad6c6c0.mp3`)
 * whenever the colossal wingless dragon completes a full loop across the Sahyadri valley.
 * Uses Web Audio API (with an HTMLAudioElement fallback) for reliable unlocking, volume scaling,
 * smooth mute fade-out, and a light escarpment echo tail.
 */

const DRAGON_ROAR_URL = '/assets/aistudio/dragon-studio-epic-dragon-roar-364481_dad6c6c0.mp3';

export interface DragonAudioController {
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
  unlock: () => void;
  triggerRoar: (distanceFactor?: number) => void;
  dispose: () => void;
}

export function createDragonAudio(): DragonAudioController {
  let ctx: AudioContext | null = null;
  let rawBytes: ArrayBuffer | null = null;
  let decodedBuffer: AudioBuffer | null = null;
  let fetchPromise: Promise<ArrayBuffer | null> | null = null;
  let decodePromise: Promise<AudioBuffer | null> | null = null;
  let muted = false;
  let disposed = false;
  let pendingDistanceFactor: number | null = null;

  let activeSource: AudioBufferSourceNode | null = null;
  let activeMasterGain: GainNode | null = null;
  let fallbackAudio: HTMLAudioElement | null = null;

  let prefetchTimer: number | null = null;

  const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

  const prefetchBytes = (): Promise<ArrayBuffer | null> => {
    if (rawBytes) return Promise.resolve(rawBytes);
    if (fetchPromise) return fetchPromise;
    fetchPromise = (async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        if (disposed) return null;
        try {
          const res = await fetch(DRAGON_ROAR_URL);
          if (res.ok) {
            const buf = await res.arrayBuffer();
            if (!disposed) rawBytes = buf;
            return buf;
          }
          if (res.status !== 429 && res.status < 500) break;
        } catch {
          /* transient error — retry below */
        }
        if (attempt < 3) await wait(600 * Math.pow(1.8, attempt));
      }
      if (!disposed) fetchPromise = null;
      return null;
    })();
    return fetchPromise;
  };

  const ensureContext = (): AudioContext | null => {
    if (disposed) return null;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    return ctx;
  };

  const ensureDecoded = (): Promise<AudioBuffer | null> => {
    if (decodedBuffer) return Promise.resolve(decodedBuffer);
    if (decodePromise) return decodePromise;

    decodePromise = (async () => {
      const audioCtx = ensureContext();
      const bytes = await prefetchBytes();
      if (!audioCtx || !bytes || disposed) return null;
      try {
        // Clone so decodeAudioData never detaches our cached buffer
        const buf = await audioCtx.decodeAudioData(bytes.slice(0));
        if (!disposed) decodedBuffer = buf;
        return buf;
      } catch {
        return null;
      }
    })();

    return decodePromise;
  };

  const stopActive = () => {
    if (activeSource && activeMasterGain && ctx) {
      try {
        activeMasterGain.gain.cancelScheduledValues(ctx.currentTime);
        activeMasterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        activeSource.stop(ctx.currentTime + 0.16);
      } catch {
        /* already stopped */
      }
    }
    activeSource = null;
    activeMasterGain = null;

    if (fallbackAudio) {
      try {
        fallbackAudio.pause();
        fallbackAudio.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  };

  const playFallback = (vol: number) => {
    if (muted || disposed) return;
    if (!fallbackAudio) {
      fallbackAudio = new Audio(DRAGON_ROAR_URL);
      fallbackAudio.preload = 'auto';
    }
    try {
      fallbackAudio.currentTime = 0;
      fallbackAudio.volume = Math.min(1, Math.max(0.1, vol));
      void fallbackAudio.play().catch(() => {
        /* autoplay blocked until gesture */
      });
    } catch {
      /* ignore */
    }
  };

  const playDecoded = (audioCtx: AudioContext, buffer: AudioBuffer, distanceFactor: number) => {
    if (muted || disposed || audioCtx.state !== 'running') return;
    stopActive();

    const now = audioCtx.currentTime;
    const vol = Math.min(0.95, Math.max(0.2, 0.78 * distanceFactor));

    const source = audioCtx.createBufferSource();
    source.buffer = buffer;

    const master = audioCtx.createGain();
    master.gain.setValueAtTime(vol, now);

    // Dry MP3 roar straight to output
    source.connect(master);
    master.connect(audioCtx.destination);

    // Light valley echo tap so the recorded roar sits naturally in the open canyon
    const delayA = audioCtx.createDelay(1.5);
    delayA.delayTime.value = 0.42;
    const echoFilter = audioCtx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 720;
    const echoGain = audioCtx.createGain();
    echoGain.gain.value = 0.16;

    master.connect(delayA);
    delayA.connect(echoFilter);
    echoFilter.connect(echoGain);
    echoGain.connect(audioCtx.destination);

    activeSource = source;
    activeMasterGain = master;

    source.onended = () => {
      if (activeSource === source) {
        activeSource = null;
        activeMasterGain = null;
      }
    };

    source.start(now);
  };

  const unlock = () => {
    const audioCtx = ensureContext();
    void prefetchBytes();
    if (audioCtx) {
      if (audioCtx.state === 'suspended') {
        void audioCtx
          .resume()
          .then(() => {
            if (pendingDistanceFactor !== null && !muted && !disposed) {
              const dist = pendingDistanceFactor;
              pendingDistanceFactor = null;
              triggerRoar(dist);
            }
          })
          .catch(() => {
            /* ignore autoplay rejection until next gesture */
          });
      }
      void ensureDecoded();
    }
  };

  const triggerRoar = (distanceFactor = 1.0) => {
    if (muted || disposed) return;
    const audioCtx = ensureContext();
    if (!audioCtx) {
      playFallback(0.78 * distanceFactor);
      return;
    }

    if (audioCtx.state === 'suspended') {
      pendingDistanceFactor = distanceFactor;
      void audioCtx
        .resume()
        .then(() => {
          if (pendingDistanceFactor !== null && !muted && !disposed) {
            const dist = pendingDistanceFactor;
            pendingDistanceFactor = null;
            triggerRoar(dist);
          }
        })
        .catch(() => {
          /* wait for next gesture */
        });
      return;
    }

    if (decodedBuffer) {
      pendingDistanceFactor = null;
      playDecoded(audioCtx, decodedBuffer, distanceFactor);
      return;
    }

    pendingDistanceFactor = distanceFactor;
    void ensureDecoded().then((buf) => {
      if (disposed || muted) return;
      const dist = pendingDistanceFactor;
      pendingDistanceFactor = null;
      if (dist === null) return;
      if (buf && audioCtx.state === 'running') {
        playDecoded(audioCtx, buf, dist);
      } else {
        playFallback(0.78 * dist);
      }
    });
  };

  // Defer background prefetch so the single model bundle loads cleanly without competing for bandwidth
  prefetchTimer = window.setTimeout(() => {
    prefetchTimer = null;
    if (!disposed) void prefetchBytes();
  }, 3200);

  return {
    isMuted: () => muted,
    setMuted: (next: boolean) => {
      muted = next;
      if (muted) {
        pendingDistanceFactor = null;
        stopActive();
      }
    },
    unlock,
    triggerRoar,
    dispose: () => {
      disposed = true;
      if (prefetchTimer !== null) {
        clearTimeout(prefetchTimer);
        prefetchTimer = null;
      }
      pendingDistanceFactor = null;
      stopActive();
      if (ctx) {
        void ctx.close().catch(() => {
          /* ignore */
        });
        ctx = null;
      }
      fallbackAudio = null;
      decodedBuffer = null;
      rawBytes = null;
      fetchPromise = null;
      decodePromise = null;
    },
  };
}
