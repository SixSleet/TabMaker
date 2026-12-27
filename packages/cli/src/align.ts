import { createSpectrum, pitchOf, type Position, type Tuning } from '@tabmaker/core';

export interface Alignment {
  /** One start time per TAB note, or null where the note was not found. */
  onsets: (number | null)[];
  /** What a reviewer should listen to. Empty means everything matched. */
  problems: string[];
}

interface Candidate {
  time: number;
  /** How sudden the attack is, relative to the take's typical attack (1 = typical). */
  strength: number;
  /** For each MIDI pitch in range, 0 to 1: how much of the newly arrived sound fits it. */
  fits: Map<number, number>;
}

const HOP_S = 0.0025;
/** Of attacks closer than this only the strongest counts: a pick often touches the string 35-50 ms before the note. */
const MIN_GAP_S = 0.06;
/** Costs of the alignment: leaving a TAB note unplayed, and leaving an attack unexplained. */
const SKIP_NOTE = 0.9;
const SKIP_ATTACK = 0.45;
/** Below this, the sound after an attack does not contain the pitch the TAB asks for. */
const PITCH_PRESENT = 0.6;

const median = (values: readonly number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/** How much new energy appears at each moment, summed over frequency. Peaks where notes are struck. */
function attackCurve(samples: Float32Array, rate: number): Float32Array {
  const size = 1024;
  const spectrum = createSpectrum(size);
  const lag = 4; // compare with 10 ms earlier
  const loud = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  const recent: Float32Array[] = [];
  return new Float32Array(Math.ceil(samples.length / rate / HOP_S)).map((_, i) => {
    const frame = spectrum(samples, Math.round(i * HOP_S * rate) - size / 2).map(m => Math.log1p((1000 * m) / (loud || 1)));
    const before = recent.length === lag ? recent.shift()! : frame;
    recent.push(frame);
    return frame.reduce((sum, m, k) => sum + Math.max(0, m - before[k]!), 0);
  });
}

function pitchFits(after: Float32Array, before: Float32Array, binHz: number, low: number, high: number): Map<number, number> {
  const fresh = after.map((m, k) => Math.max(0, m - before[k]!));
  const near = (hz: number) => {
    let best = 0;
    for (let k = Math.max(1, Math.floor((hz * 0.985) / binHz)); k <= Math.ceil((hz * 1.015) / binHz); k++) best = Math.max(best, fresh[k] ?? 0);
    return Math.sqrt(best);
  };
  const salience = new Map<number, number>();
  for (let midi = low; midi <= high; midi++) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    let sum = 0;
    // Overtones support a pitch; energy half-way between them means the true pitch is lower.
    for (let h = 1; h <= 8; h++) sum += (near(h * hz) - 0.6 * near((h - 0.5) * hz)) / Math.sqrt(h);
    salience.set(midi, Math.max(0, sum));
  }
  const top = Math.max(...salience.values());
  return new Map([...salience].map(([midi, s]) => [midi, top > 0 ? s / top : 0]));
}

function findAttacks(samples: Float32Array, rate: number, low: number, high: number): Candidate[] {
  const curve = attackCurve(samples, rate);
  const peaks: number[] = [];
  const reach = Math.round(MIN_GAP_S / HOP_S);
  const background = median([...curve]);
  const top = curve.reduce((a, b) => Math.max(a, b), 0);
  curve.forEach((v, i) => {
    if (v <= background + 0.05 * (top - background) || v < 1) return;
    for (let j = i - reach; j <= i + reach; j++) if ((curve[j] ?? 0) > v || (curve[j] === v && j < i)) return;
    peaks.push(i);
  });
  const typical = median(peaks.map(i => curve[i]!).toSorted((a, b) => b - a).slice(0, Math.ceil(peaks.length / 2))) || 1;

  const size = 16384;
  const spectrum = createSpectrum(size, Math.round(rate * 0.09));
  return peaks.map(i => {
    const time = i * HOP_S;
    const at = Math.round(time * rate);
    const after = spectrum(samples, at + Math.round(rate * 0.008));
    const before = spectrum(samples, at - Math.round(rate * 0.092));
    return { time, strength: Math.min(1.5, curve[i]! / typical), fits: pitchFits(after, before, rate / size, low, high) };
  });
}

/**
 * Finds when each TAB note was played, using attacks and pitch but never basic-pitch, so that the reference
 * times don't come from the system under test. Works like a text diff: TAB notes and attacks are lined up in
 * order, and either side may have items the other lacks.
 */
export function proposeTimes(samples: Float32Array, rate: number, positions: readonly Position[], tuning: Tuning): Alignment {
  const pitches = positions.map(p => pitchOf(tuning, p.string, p.fret));
  const attacks = findAttacks(samples, rate, Math.min(...tuning.openMidi), Math.max(...tuning.openMidi) + tuning.maxFret);
  const reward = (note: number, attack: Candidate) => {
    const fit = attack.fits.get(pitches[note]!)!;
    return (fit < PITCH_PRESENT ? -0.5 : 0) + 1.5 * fit + 0.5 * attack.strength - 1;
  };

  // best[i][c]: best total using the first i notes and the first c attacks.
  const best = Array.from({ length: pitches.length + 1 }, () => new Float64Array(attacks.length + 1));
  const move = Array.from({ length: pitches.length + 1 }, () => new Uint8Array(attacks.length + 1)); // 1 match, 2 skip note, 3 skip attack
  for (let i = 0; i <= pitches.length; i++) {
    for (let c = 0; c <= attacks.length; c++) {
      if (!i && !c) continue;
      const match = i && c ? best[i - 1]![c - 1]! + reward(i - 1, attacks[c - 1]!) : -Infinity;
      const skipNote = i ? best[i - 1]![c]! - SKIP_NOTE : -Infinity;
      const skipAttack = c ? best[i]![c - 1]! - SKIP_ATTACK * attacks[c - 1]!.strength : -Infinity;
      best[i]![c] = Math.max(match, skipNote, skipAttack);
      move[i]![c] = best[i]![c] === match ? 1 : best[i]![c] === skipNote ? 2 : 3;
    }
  }

  const onsets: (number | null)[] = pitches.map(() => null);
  const unexplained: Candidate[] = [];
  for (let i = pitches.length, c = attacks.length; i || c; ) {
    const step = move[i]![c]!;
    if (step === 1) onsets[--i] = attacks[--c]!.time;
    else if (step === 2) i--;
    else unexplained.unshift(attacks[--c]!);
  }

  const place = (i: number) => `note ${i + 1} (string ${positions[i]!.string}, fret ${positions[i]!.fret})`;
  const problems = onsets.flatMap((time, i) => {
    if (time === null) return [`${place(i)} was not found`];
    const attack = attacks.find(a => a.time === time)!;
    return attack.fits.get(pitches[i]!)! < PITCH_PRESENT ? [`${place(i)} at ${time.toFixed(2)} s doesn't sound like that pitch`] : [];
  });
  for (const { time, strength } of unexplained) if (strength > 0.6) problems.push(`there may be an extra note at ${time.toFixed(2)} s`);
  return { onsets, problems };
}
