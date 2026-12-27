/** Small sounds made in the browser, and Ben's stand-in voice for typed play. No audio files. */
let ctx: AudioContext | null = null;

export function unlockSound() {
  try { ctx ??= new AudioContext(); void ctx.resume(); } catch { /* no sound on this device */ }
}

function tone(freq: number, at: number, length: number, type: OscillatorType, volume: number, to?: number) {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime + at, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t); osc.stop(t + length);
}

export const sounds = {
  step: () => { tone(180, 0, 0.07, "triangle", 0.16, 90); tone(150, 0.2, 0.07, "triangle", 0.12, 80); },
  bump: () => { tone(140, 0, 0.25, "square", 0.12, 50); },
  arrive: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, "triangle", 0.16)),
  horn: () => { tone(620, 0, 0.12, "square", 0.05); tone(620, 0.17, 0.2, "square", 0.05); },
  motorbike: () => { tone(70, 0, 0.9, "sawtooth", 0.05, 150); },
};

export function readAloud(text: string) {
  if (typeof speechSynthesis === "undefined") return;
  hush();
  const words = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  words.voice = voices.find((v) => /\b(male|daniel|james|arthur|aaron|guy|ryan)\b/i.test(v.name) && !/female/i.test(v.name)) ?? voices[0] ?? null;
  words.lang = "en-GB"; words.rate = 0.98; words.pitch = 1.05;
  speechSynthesis.speak(words);
}
export function hush() { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }
