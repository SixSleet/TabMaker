/** SYNTHETIC test signals. They only check the maths; no accuracy score may ever be based on them. */

export interface Pluck {
  onset: number;
  midi: number;
  amplitude?: number;
  /** Seconds until the string is stopped. */
  length?: number;
}

/** Decaying overtones with a short noisy attack, plus quiet background noise. */
export function syntheticPlucks(plucks: readonly Pluck[], seconds: number, sampleRate = 48000, noise = 0.0005): Float32Array {
  let seed = 1;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const out = Float32Array.from({ length: Math.round(seconds * sampleRate) }, () => random() * noise);
  for (const { onset, midi, amplitude = 0.3, length = 1.5 } of plucks) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    const start = Math.round(onset * sampleRate);
    for (let i = 0; i < length * sampleRate && start + i < out.length; i++) {
      const t = i / sampleRate;
      const release = Math.min(1, (length - t) / 0.01);
      let v = random() * 0.3 * Math.exp(-t / 0.004);
      for (let h = 1; h <= 12 && h * hz < sampleRate / 2; h++) v += (Math.sin(2 * Math.PI * h * hz * t) / h) * Math.exp(-t * (1 + 0.6 * h));
      out[start + i] = out[start + i]! + amplitude * release * Math.min(1, t / 0.001) * v;
    }
  }
  return out;
}
