export interface Wav {
  sampleRate: number;
  /** Mono, -1 to 1. */
  samples: Float32Array;
  comment?: string;
}

const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;

function reader(view: DataView, format: number, bits: number): (offset: number) => number {
  if (format === PCM && bits === 16) return o => view.getInt16(o, true) / 2 ** 15;
  if (format === PCM && bits === 24) return o => ((view.getInt8(o + 2) << 16) | view.getUint16(o, true)) / 2 ** 23;
  if (format === PCM && bits === 32) return o => view.getInt32(o, true) / 2 ** 31;
  if (format === PCM && bits === 8) return o => (view.getUint8(o) - 128) / 2 ** 7;
  if (format === FLOAT && bits === 32) return o => view.getFloat32(o, true);
  if (format === FLOAT && bits === 64) return o => view.getFloat64(o, true);
  throw new Error(`This WAV is compressed or unusual (format ${format}, ${bits}-bit); record as plain 16 or 24-bit WAV`);
}

/** Reads a WAV of any common sample type and mixes it to mono. */
export function decodeWav(bytes: Uint8Array): Wav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (offset: number, length: number) => new TextDecoder().decode(bytes.subarray(offset, offset + length));
  if (bytes.length < 12 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') throw new Error('This is not a WAV file');

  let fmt: { format: number; channels: number; sampleRate: number; bits: number } | undefined;
  let comment: string | undefined;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = text(at, 4);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (body + size > bytes.length) throw new Error('This WAV is cut short; copy or record it again');
    if (id === 'fmt ') {
      const format = view.getUint16(body, true);
      fmt = {
        format: format === EXTENSIBLE ? view.getUint16(body + 24, true) : format,
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === 'LIST' && text(body, 8) === 'INFOICMT') {
      comment = text(body + 12, view.getUint32(body + 8, true)).replace(/\0+$/, '');
    } else if (id === 'data') {
      if (!fmt) break;
      const { channels, bits } = fmt;
      const sample = reader(view, fmt.format, bits);
      const step = bits / 8;
      const samples = new Float32Array(Math.floor(size / (step * channels)));
      for (let i = 0; i < samples.length; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += sample(body + (i * channels + c) * step);
        samples[i] = sum / channels;
      }
      return { sampleRate: fmt.sampleRate, samples, ...(comment === undefined ? {} : { comment }) };
    }
    at = body + size + (size % 2);
  }
  throw new Error('This WAV has no audio in it');
}

/** Writes mono 16-bit WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number, comment?: string): Uint8Array {
  const note = comment === undefined ? null : new TextEncoder().encode(`${comment}\0`);
  const noteSize = note ? note.length + (note.length % 2) : 0;
  const listSize = note ? 8 + 12 + noteSize : 0;
  const dataSize = samples.length * 2;
  const bytes = new Uint8Array(44 + listSize + dataSize);
  const view = new DataView(bytes.buffer);
  let at = 0;
  const text = (s: string) => { bytes.set(new TextEncoder().encode(s), at); at += s.length; };
  const u32 = (v: number) => { view.setUint32(at, v, true); at += 4; };
  const u16 = (v: number) => { view.setUint16(at, v, true); at += 2; };

  text('RIFF'); u32(bytes.length - 8); text('WAVE');
  text('fmt '); u32(16); u16(PCM); u16(1); u32(sampleRate); u32(sampleRate * 2); u16(2); u16(16);
  if (note) {
    text('LIST'); u32(12 + noteSize); text('INFOICMT'); u32(note.length);
    bytes.set(note, at);
    at += noteSize;
  }
  text('data'); u32(dataSize);
  for (let i = 0; i < samples.length; i++) view.setInt16(at + i * 2, Math.max(-32768, Math.min(32767, Math.round(samples[i]! * 32768))), true);
  return bytes;
}
