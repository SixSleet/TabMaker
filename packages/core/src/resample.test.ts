import { expect, test } from 'vitest';
import { resample } from './resample.ts';

const tone = (hz: number, rate: number, seconds = 0.5, amplitude = 0.5) =>
  new Float32Array(rate * seconds).map((_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate));
const middle = (x: Float32Array) => x.subarray(x.length * 0.2, x.length * 0.8);
const peak = (x: Float32Array) => x.reduce((max, v) => Math.max(max, Math.abs(v)), 0);

test.each([48000, 44100, 96000, 16000])('from %i Hz, a tone keeps its pitch, level and timing', rate => {
  const out = resample(tone(1000, rate), rate, 22050);
  const expected = tone(1000, 22050);
  expect(out.length).toBe(expected.length);
  expect(peak(middle(out.map((v, i) => v - expected[i]!)))).toBeLessThan(0.002);
});

test.each([48000, 44100])('from %i Hz, sound above the new limit disappears instead of folding back', rate => {
  for (const hz of [12500, 15000, 19000]) expect(peak(middle(resample(tone(hz, rate), rate, 22050)))).toBeLessThan(0.0005);
});

test('a click stays where it was', () => {
  const click = new Float32Array(48000);
  click[24000] = 1;
  const out = resample(click, 48000, 22050);
  expect(out.indexOf(peak(out))).toBe(11025);
});

test('nothing to do, and nothing to work with', () => {
  const same = tone(440, 22050);
  expect(resample(same, 22050, 22050)).toEqual(same);
  expect(resample(new Float32Array(0), 48000, 22050)).toHaveLength(0);
});
