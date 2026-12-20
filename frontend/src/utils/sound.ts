type AudioContextConstructor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function isAudioSupported(): boolean {
  return getAudioContextConstructor() !== null;
}

function getOrCreateContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => {
        // Ignore autoplay/gesture block
      });
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = "sine"
): void {
  try {
    const now = ctx.currentTime + startOffsetSec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Fail safely if audio nodes cannot be scheduled
  }
}

export function playDecreeRulingSound(muted: boolean): void {
  if (muted) return;
  const ctx = getOrCreateContext();
  if (!ctx) return;
  playTone(ctx, 440, 0, 0.14, 0.035, "triangle");
  playTone(ctx, 554.37, 0.07, 0.18, 0.03, "sine");
}

export function playVerdictSound(outcome: "victory" | "collapse", muted: boolean): void {
  if (muted) return;
  const ctx = getOrCreateContext();
  if (!ctx) return;
  if (outcome === "victory") {
    playTone(ctx, 392.0, 0, 0.18, 0.04, "triangle");
    playTone(ctx, 493.88, 0.09, 0.2, 0.04, "triangle");
    playTone(ctx, 587.33, 0.18, 0.32, 0.045, "sine");
  } else {
    playTone(ctx, 293.66, 0, 0.22, 0.04, "triangle");
    playTone(ctx, 220.0, 0.14, 0.36, 0.045, "sine");
  }
}
