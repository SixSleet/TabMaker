export type Spectrum = (samples: Float32Array, start: number) => Float32Array;

/**
 * Prepares a magnitude spectrum of `size` points over `length` samples (Hann window, zero-padded).
 * Bin `k` is `k * sampleRate / size` Hz. A sine of amplitude A reads as A.
 */
export function createSpectrum(size: number, length = size): Spectrum {
  if (size < 2 || size & (size - 1)) throw new RangeError(`FFT size must be a power of two, not ${size}`);
  const window = Float64Array.from({ length }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
  const scale = 2 / window.reduce((a, b) => a + b, 0);
  const cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
  const sin = Float64Array.from({ length: size / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / size));
  const bits = Math.log2(size);
  const reversed = Uint32Array.from({ length: size }, (_, i) => {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    return r;
  });
  const re = new Float64Array(size);
  const im = new Float64Array(size);

  return (samples, start) => {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < length; i++) re[reversed[i]!] = (samples[start + i] ?? 0) * window[i]!;
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (2 * half);
      for (let base = 0; base < size; base += 2 * half) {
        for (let k = 0; k < half; k++) {
          const a = base + k;
          const b = a + half;
          const wr = cos[k * stride]!;
          const wi = sin[k * stride]!;
          const tr = re[b]! * wr - im[b]! * wi;
          const ti = re[b]! * wi + im[b]! * wr;
          re[b] = re[a]! - tr;
          im[b] = im[a]! - ti;
          re[a] = re[a]! + tr;
          im[a] = im[a]! + ti;
        }
      }
    }
    return Float32Array.from({ length: size / 2 + 1 }, (_, k) => Math.hypot(re[k]!, im[k]!) * scale);
  };
}
