import { createSpectrum } from './spectrum.ts';

export type ProblemKind = 'silent' | 'quiet' | 'clipped' | 'noisy' | 'no-silence' | 'muffled' | 'gated' | 'levelled' | 'interrupted';

export interface ClipCheck {
  problems: { kind: ProblemKind; message: string }[];
  peakDb: number;
  /** Level of the quietest moments. */
  noiseDb: number;
  /** Treble (4-8 kHz) against middle (0.5-4 kHz) while strings are struck. */
  trebleDb: number;
  /** Median fading speed of ringing notes, or null when no note rings long enough to tell. */
  decayDbPerS: number | null;
}

export const CLIP_MESSAGES: Record<ProblemKind, string> = {
  silent: 'There is no sound in this take. Check that the page may use the microphone, then record again.',
  quiet: 'This take is very quiet. Move the phone closer or play louder.',
  clipped: 'The sound is distorted because it was too loud. Move the phone further away.',
  noisy: 'There is a lot of background noise. Find a quieter place or move the phone closer.',
  'no-silence': 'Wait 2 seconds after you start recording before you play the first note.',
  muffled: 'The high frequencies are missing. Something is filtering the sound, or the microphone is covered.',
  gated: 'The quiet parts are cut to silence. Noise suppression seems to be on.',
  levelled: 'The notes do not fade as strings do. Automatic volume seems to be on.',
  interrupted: 'The sound stops partway, as if the phone was locked or another app took the microphone. Record again.',
};

const FRAME_S = 0.01;
const db = (power: number) => 10 * Math.log10(power + 1e-12);
const quantile = (values: readonly number[], q: number) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * q)] ?? -120;

/** Seconds of the longest stretch of exact zeros after the first sound. */
function longestGap(samples: Float32Array, rate: number): number {
  let longest = 0;
  let run = 0;
  for (let i = samples.findIndex(v => v !== 0); i >= 0 && i < samples.length; i++) {
    run = samples[i] === 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest / rate;
}

/**
 * Counts swings that nearly fill the scale. Flat tops can't be used: the browser's resampling rounds them off.
 * On GuitarSet: no false alarms, and 97% of takes caught that were only 1.5 times too loud.
 */
function isClipped(samples: Float32Array): boolean {
  let count = 0;
  let highest = 0;
  let positive = true;
  for (const v of samples) {
    if (v > 0 !== positive) {
      if (highest >= 0.95) count++;
      highest = 0;
      positive = v > 0;
    }
    highest = Math.max(highest, Math.abs(v));
  }
  return count >= 10;
}

function trebleAt(samples: Float32Array, rate: number, attacks: readonly number[]): number {
  const size = 2048;
  const spectrum = createSpectrum(size);
  let middle = 0;
  let treble = 0;
  for (const attack of attacks) {
    spectrum(samples, Math.round(attack * FRAME_S * rate) - size / 2).forEach((m, k) => {
      const hz = (k * rate) / size;
      if (hz >= 500 && hz < 4000) middle += m * m;
      else if (hz >= 4000 && hz < 8000) treble += m * m;
    });
  }
  return db(treble) - db(middle);
}

/** Fading speed in dB per second between two frames, by least squares. */
function slope(levels: readonly number[], from: number, to: number): number {
  const n = to - from;
  const middle = (n - 1) / 2;
  let top = 0;
  let bottom = 0;
  for (let i = 0; i < n; i++) {
    top += (i - middle) * levels[from + i]!;
    bottom += (i - middle) ** 2;
  }
  return top / bottom / FRAME_S;
}

/**
 * Looks for anything that would make a take useless for measuring, above all processing by the phone.
 * Limits come from the 180 unprocessed microphone recordings in GuitarSet. Treble is never below -18 dB there, and -44 dB
 * or less after a telephone filter. Notes fading slower than 4 dB/s catch 85% of imitated automatic gain, for 1.4% false alarms.
 */
export function checkClip(samples: Float32Array, rate: number): ClipCheck {
  const size = Math.round(rate * FRAME_S);
  const levels = Array.from({ length: Math.floor(samples.length / size) }, (_, f) => {
    let sum = 0;
    for (let i = f * size; i < (f + 1) * size; i++) sum += samples[i]! ** 2;
    return db(sum / size);
  });
  const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const peakDb = db(peak ** 2);
  const noiseDb = quantile(levels, 0.05);
  const loudDb = quantile(levels, 0.95);

  const attacks: number[] = [];
  levels.forEach((level, f) => {
    if (f >= 3 && level > loudDb - 25 && level - levels[f - 3]! > 8 && f - (attacks.at(-1) ?? -99) > 6) attacks.push(f);
  });
  const slopes = attacks.flatMap((attack, i) => {
    const from = attack + 10;
    const to = Math.min((attacks[i + 1] ?? levels.length) - 5, attack + 160);
    // Only while the note is well above the noise; what follows is not its own fading.
    let end = from;
    while (end < to && levels[end]! > Math.max(noiseDb + 10, loudDb - 40)) end++;
    return end - from >= 50 ? [slope(levels, from, end)] : [];
  });
  const decayDbPerS = slopes.length >= 3 ? quantile(slopes, 0.5) : null;
  const trebleDb = trebleAt(samples, rate, attacks);
  const startDb = quantile(levels.slice(0, Math.round(0.5 / FRAME_S)), 0.5);

  const found: ProblemKind[] = [];
  if (peakDb < -50) found.push('silent');
  else {
    if (peakDb < -34) found.push('quiet');
    if (isClipped(samples)) found.push('clipped');
    // Playing from the start is louder than the quietest moments; a noisy room is not.
    if (startDb > loudDb - 25 && startDb > noiseDb + 10) found.push('no-silence');
    else if (loudDb - noiseDb < 30) found.push('noisy');
    if (attacks.length && trebleDb < -30) found.push('muffled');
    if (levels.filter(l => l < -90).length > 0.05 * levels.length) found.push('gated');
    if (decayDbPerS !== null && decayDbPerS > -4) found.push('levelled');
    if (longestGap(samples, rate) > 3) found.push('interrupted');
  }
  return { problems: found.map(kind => ({ kind, message: CLIP_MESSAGES[kind] })), peakDb, noiseDb, trebleDb, decayDbPerS };
}
