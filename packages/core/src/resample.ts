/** Filter length to each side, in samples of the slower rate. */
const REACH = 24;
/** Where the filter cuts, as a share of the highest frequency the slower rate can hold. */
const CUT = 0.92;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Changes the sample rate with a windowed-sinc low-pass. The phone and the harness use this same code. */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples.slice();
  const step = from / to;
  const scale = Math.max(1, step);
  const reach = Math.ceil(REACH * scale);
  // Outputs fall on a repeating pattern of positions between inputs, so each filter is needed only once.
  const phases = to / gcd(from, to);
  const filters = Array.from({ length: phases }, (_, phase) => {
    const offset = (phase * step) % 1;
    const taps = Float32Array.from({ length: 2 * reach }, (_, i) => {
      const x = (i - reach + 1 - offset) / scale;
      if (Math.abs(x) >= REACH) return 0;
      const sinc = x ? Math.sin(Math.PI * CUT * x) / (Math.PI * CUT * x) : 1;
      const u = x / REACH; // Blackman window
      return sinc * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u));
    });
    const sum = taps.reduce((a, b) => a + b, 0);
    return taps.map(v => v / sum);
  });
  return new Float32Array(Math.floor((samples.length * to) / from)).map((_, n) => {
    const filter = filters[n % phases]!;
    const first = Math.floor((n * from) / to + 1e-9) - reach + 1;
    let sum = 0;
    for (let i = Math.max(0, -first); i < filter.length && first + i < samples.length; i++) sum += samples[first + i]! * filter[i]!;
    return sum;
  });
}
