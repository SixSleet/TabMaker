import { describe, expect, test } from 'vitest';
import { syntheticPlucks } from '../test/synthetic.ts';
import { checkClip } from './clip-check.ts';

const RATE = 48000;
/** The test clip: six open strings, three seconds each, after a silent start. */
const strings = [40, 45, 50, 55, 59, 64];
const clip = (noise = 0.0005) => syntheticPlucks(strings.map((midi, i) => ({ midi, onset: 2 + i * 3, length: 2.9 })), 20, RATE, noise);
const kinds = (samples: Float32Array) => checkClip(samples, RATE).problems.map(p => p.kind);

/** Processing that phones apply to speech, imitated. */
const gate = (samples: Float32Array) => {
  let level = 0;
  return samples.map(v => { level = Math.max(Math.abs(v), level * 0.9995); return level < 0.04 ? 0 : v; });
};
const autoGain = (samples: Float32Array) => {
  let level = 0.2;
  return samples.map(v => { level = Math.max(Math.abs(v), level * 0.99995, 0.01); return (0.3 * v) / level; });
};
/** A sharp cut at the top of the telephone band, as speech processing makes. */
const telephone = (samples: Float32Array) => {
  const half = 100;
  const taps = Array.from({ length: 2 * half + 1 }, (_, i) => {
    const n = i - half;
    const cut = (2 * 3400) / RATE;
    return (n ? Math.sin(Math.PI * cut * n) / (Math.PI * n) : cut) * (0.5 + 0.5 * Math.cos((Math.PI * n) / half));
  });
  return samples.map((_, i) => taps.reduce((sum, tap, j) => sum + tap * (samples[i + j - half] ?? 0), 0));
};

test('a clean clip has no problems, and reports its levels', () => {
  const { problems, peakDb, noiseDb } = checkClip(clip(), RATE);
  expect(problems).toEqual([]);
  expect(peakDb).toBeGreaterThan(-12);
  expect(noiseDb).toBeLessThan(-60);
});

describe('finds what would spoil the measurements', () => {
  test('silence', () => {
    expect(kinds(new Float32Array(RATE * 5))).toEqual(['silent']);
    expect(kinds(new Float32Array(0))).toEqual(['silent']);
    expect(kinds(clip().map(v => v * 0.001))).toEqual(['silent']);
  });
  test('too quiet', () => expect(kinds(clip(0).map(v => v * 0.02))).toContain('quiet'));
  test('clipping', () => expect(kinds(clip().map(v => Math.max(-0.99, Math.min(0.99, v * 6))))).toContain('clipped'));
  test('clipping that resampling has smoothed over', () => {
    const loud = clip().map(v => Math.max(-0.99, Math.min(0.99, v * 4)));
    const step = 48000 / 44100;
    const resampled = new Float32Array(Math.floor(loud.length / step) - 1).map((_, i) => {
      const at = Math.floor(i * step);
      const t = i * step - at;
      return loud[at]! * (1 - t) + loud[at + 1]! * t;
    });
    // The low-pass of a real resampler, which makes flat tops wavy.
    const smooth = resampled.map((v, i) => -0.08 * (resampled[i - 2] ?? 0) + 0.2 * (resampled[i - 1] ?? 0) + 0.76 * v + 0.2 * (resampled[i + 1] ?? 0) - 0.08 * (resampled[i + 2] ?? 0));
    expect(checkClip(smooth, 44100).problems.map(p => p.kind)).toEqual(['clipped']);
  });
  test('a noisy room', () => expect(kinds(clip(0.03))).toEqual(['noisy']));
  test('missing treble', () => expect(kinds(telephone(clip().subarray(0, RATE * 6)))).toEqual(['muffled']));
  test('a noise gate, which cuts the end of notes', () => expect(kinds(gate(clip()))).toContain('gated'));
  test('automatic gain, which stops notes from fading', () => expect(kinds(autoGain(clip()))).toContain('levelled'));
  test('sound that stops halfway, as when the phone locks', () => {
    const cut = clip();
    cut.fill(0, RATE * 9);
    expect(kinds(cut)).toContain('interrupted');
  });
  test('no silent start, without also blaming the room', () => expect(kinds(clip().subarray(RATE * 2.2))).toEqual(['no-silence']));
});

test('every problem says what to do', () => {
  for (const { message } of checkClip(autoGain(clip()), RATE).problems) expect(message.length).toBeGreaterThan(20);
});
