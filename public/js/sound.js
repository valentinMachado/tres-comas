/**
 * The show's sounds, made with the Web Audio API rather than shipped as files:
 * short tones, nobody's jingle (docs/DESIGN.md). Switchable off, and the
 * choice is remembered.
 */

const STORAGE_KEY = "ruissellement.sound";

/**
 * Each sound as notes: frequency in hertz, start and length in seconds, and
 * the oscillator's wave.
 *
 * @type {Record<string, { wave: OscillatorType,
 *   notes: Array<[number, number, number]> }>}
 */
const SOUNDS = {
  tick: { wave: "square", notes: [[880, 0, 0.04]] },
  pick: { wave: "triangle", notes: [[440, 0, 0.08]] },
  right: {
    wave: "triangle",
    notes: [
      [523, 0, 0.12],
      [659, 0.1, 0.12],
      [784, 0.2, 0.25],
    ],
  },
  wrong: {
    wave: "sawtooth",
    notes: [
      [196, 0, 0.18],
      [147, 0.16, 0.3],
    ],
  },
  timeout: { wave: "square", notes: [[110, 0, 0.5]] },
};

/**
 * The page's sound: on unless the player turned it off.
 *
 * @returns {{ readonly on: boolean, toggle(): boolean, play(name: string): void }}
 */
export function createSound() {
  /** @type {AudioContext | null} */
  let context = null;

  return {
    get on() {
      return localStorage.getItem(STORAGE_KEY) !== "off";
    },
    toggle() {
      localStorage.setItem(STORAGE_KEY, this.on ? "off" : "on");
      return this.on;
    },
    play(name) {
      const sound = SOUNDS[name];
      if (!sound || !this.on) return;
      // Browsers start audio only after a gesture: the first play follows one.
      context ??= new AudioContext();
      const now = context.currentTime;
      for (const [frequency, start, length] of sound.notes) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = sound.wave;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.08, now + start);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(now + start);
        oscillator.stop(now + start + length);
      }
    },
  };
}
