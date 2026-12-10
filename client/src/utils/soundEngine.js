const SOUND_ID_KEY = 'bulkmail_completion_sound';
const SOUND_VOL_KEY = 'bulkmail_completion_sound_vol';

export const COMPLETION_SOUNDS = [
  { id: 'zen-koi', name: 'Zen Koi Chime', desc: 'Soft harmonic C5 -> G5' },
  { id: 'success-bell', name: 'Crisp Success Bell', desc: 'Bright C5 -> E5 -> G5 triad' },
  { id: 'minimal-ping', name: 'Minimal Ping', desc: 'Clean single crystal A5 ding' },
  { id: 'triple-pop', name: 'Triple Pop', desc: 'Upbeat E5 -> G#5 -> B5' },
  { id: 'cloud-swell', name: 'Cloud Stage Chime', desc: 'Warm F5+A5 -> C6 finish' },
  { id: 'classic-ding', name: 'Classic Studio Ding', desc: 'Clear D5 -> A5 double bell' },
  { id: 'off', name: 'Muted (Off)', desc: 'Silent completion' },
];

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(ctx, freq, startOffset, dur, vol, type = 'sine', attack = 0.012) {
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

export function getSavedSoundPrefs() {
  let id = 'zen-koi';
  let volume = 65;
  try {
    const storedId = localStorage.getItem(SOUND_ID_KEY);
    if (storedId) id = storedId;
    const storedVol = localStorage.getItem(SOUND_VOL_KEY);
    if (storedVol !== null && !Number.isNaN(Number(storedVol))) {
      volume = Math.max(0, Math.min(100, Number(storedVol)));
    }
  } catch {}
  return { id, volume };
}

export function saveSoundPrefsLocally(id, volume) {
  try {
    if (id !== undefined) localStorage.setItem(SOUND_ID_KEY, id);
    if (volume !== undefined) localStorage.setItem(SOUND_VOL_KEY, String(volume));
  } catch {}
}

export function playChimeById(id, volumePct = 65) {
  if (!id || id === 'off') return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const master = (Math.max(0, Math.min(100, Number(volumePct))) / 100) * 0.35;
  if (master <= 0.001) return;

  if (id === 'zen-koi') {
    playTone(ctx, 523.25, 0.00, 0.55, master, 'sine');
    playTone(ctx, 1046.5, 0.00, 0.45, master * 0.25, 'triangle');
    playTone(ctx, 783.99, 0.16, 0.75, master, 'sine');
    playTone(ctx, 1567.98, 0.16, 0.55, master * 0.22, 'sine');
  } else if (id === 'success-bell') {
    playTone(ctx, 523.25, 0.00, 0.35, master * 0.9, 'triangle');
    playTone(ctx, 659.25, 0.11, 0.40, master * 0.95, 'triangle');
    playTone(ctx, 783.99, 0.22, 0.70, master, 'sine');
    playTone(ctx, 1046.5, 0.34, 0.85, master * 0.8, 'sine');
  } else if (id === 'minimal-ping') {
    playTone(ctx, 880.0, 0.00, 0.65, master, 'sine');
    playTone(ctx, 1760.0, 0.00, 0.35, master * 0.2, 'sine');
  } else if (id === 'triple-pop') {
    playTone(ctx, 659.25, 0.00, 0.18, master * 0.9, 'sine', 0.008);
    playTone(ctx, 830.61, 0.11, 0.18, master * 0.95, 'sine', 0.008);
    playTone(ctx, 987.77, 0.22, 0.45, master, 'triangle', 0.01);
  } else if (id === 'cloud-swell') {
    playTone(ctx, 698.46, 0.00, 0.55, master * 0.65, 'sine', 0.04);
    playTone(ctx, 880.0, 0.00, 0.55, master * 0.65, 'sine', 0.04);
    playTone(ctx, 1046.5, 0.18, 0.80, master, 'sine', 0.03);
  } else if (id === 'classic-ding') {
    playTone(ctx, 587.33, 0.00, 0.30, master, 'triangle');
    playTone(ctx, 880.0, 0.14, 0.75, master, 'sine');
    playTone(ctx, 1760.0, 0.14, 0.45, master * 0.25, 'sine');
  }
}

export function playSavedCompletionChime() {
  const { id, volume } = getSavedSoundPrefs();
  playChimeById(id, volume);
}

if (typeof window !== 'undefined') {
  const unlockOnGesture = () => {
    getAudioContext();
    window.removeEventListener('pointerdown', unlockOnGesture);
    window.removeEventListener('keydown', unlockOnGesture);
  };
  window.addEventListener('pointerdown', unlockOnGesture, { once: true, passive: true });
  window.addEventListener('keydown', unlockOnGesture, { once: true, passive: true });
}
