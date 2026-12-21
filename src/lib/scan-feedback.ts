// Sonido y vibración del escáner. En iPhone no hay vibración web y el sonido solo
// funciona después de tocar la pantalla una vez (ver `unlockSound`).

const MUTE_KEY = "attendapp_scanner_muted";
let audio: AudioContext | null = null;

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Modo privado: la preferencia dura solo esta visita
  }
}

/** Llamar desde un toque del usuario */
export function unlockSound() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {
    // Navegador sin Web Audio
  }
}

type Tone = "success" | "error" | "attention";

/** [frecuencia Hz, inicio s, duración s] */
const TONES: Record<Tone, [number, number, number][]> = {
  success: [[880, 0, 0.1], [1320, 0.11, 0.16]],
  attention: [[660, 0, 0.12]],
  error: [[220, 0, 0.2], [180, 0.24, 0.3]],
};

const VIBRATION: Record<Tone, number[]> = {
  success: [90],
  attention: [40],
  error: [180, 80, 180],
};

export function playFeedback(tone: Tone, muted: boolean) {
  navigator.vibrate?.(VIBRATION[tone]);
  if (muted || !audio || audio.state !== "running") return;
  for (const [frequency, start, duration] of TONES[tone]) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const from = audio.currentTime + start;
    oscillator.type = tone === "error" ? "square" : "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(tone === "error" ? 0.15 : 0.35, from);
    gain.gain.exponentialRampToValueAtTime(0.001, from + duration);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(from);
    oscillator.stop(from + duration);
  }
}
