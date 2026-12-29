import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { type GraphModel, loadGraphModel } from '@tensorflow/tfjs-converter';
import { io, ready, setBackend, type Tensor, tensor3d } from '@tensorflow/tfjs-core';
import { resample } from './resample.ts';

/** basic-pitch's network covers the 88 piano keys, A0 to C8. */
export const PITCHES = 88;
export const LOWEST_PITCH = 21;

const RATE = 22050;
/** Samples per row of output. */
const HOP = 256;
const WINDOW = 43844;
/** Rows dropped at each end of a window, where the network lacks context. */
const EDGE = 15;
const ROWS = 172;
const KEPT = ROWS - 2 * EDGE;
const STEP = WINDOW - 2 * EDGE * HOP;

export interface NoteModelFiles {
  model: { modelTopology: object; weightsManifest: { weights: io.WeightsManifestEntry[] }[] };
  weights: ArrayBuffer;
  /** Folder or URL of the tfjs-backend-wasm files, with a slash at the end. */
  wasmFolder: string;
}

/** For every row (about 11.6 ms) and pitch, from 0 to 1: does it sound, and does it start here? Stored row by row. */
export interface PitchActivity {
  rows: number;
  frames: Float32Array;
  onsets: Float32Array;
  /** Start of a row in seconds. Windows don't hold a whole number of rows, so this isn't a plain multiple. */
  timeOf(row: number): number;
}

export interface NoteModel {
  listen(samples: Float32Array, sampleRate: number): Promise<PitchActivity>;
}

/**
 * Runs basic-pitch's network on the WASM engine. We cut the sound into windows ourselves: the package's own code
 * for that fails on WASM and never frees its memory.
 */
export async function loadNoteModel({ model: json, weights, wasmFolder }: NoteModelFiles): Promise<NoteModel> {
  setWasmPaths(wasmFolder);
  await setBackend('wasm');
  await ready();
  const model: GraphModel = await loadGraphModel(io.fromMemory({
    modelTopology: json.modelTopology, weightSpecs: json.weightsManifest[0]!.weights, weightData: weights,
  }));

  return {
    async listen(samples, sampleRate) {
      const sound = resample(samples, sampleRate, RATE);
      const windows = Math.ceil(sound.length / STEP);
      const rows = Math.min(windows * KEPT, Math.ceil((sound.length / STEP) * KEPT));
      const frames = new Float32Array(windows * KEPT * PITCHES);
      const onsets = new Float32Array(windows * KEPT * PITCHES);
      for (let w = 0; w < windows; w++) {
        const input = new Float32Array(WINDOW);
        const start = w * STEP - EDGE * HOP;
        input.set(sound.subarray(Math.max(0, start), start + WINDOW), Math.max(0, -start));
        const x = tensor3d(input, [1, WINDOW, 1]);
        const [frame, onset] = model.execute(x, ['Identity_1', 'Identity_2']) as Tensor[];
        const keep = async (tensor: Tensor, into: Float32Array) => {
          into.set((await tensor.data()).subarray(EDGE * PITCHES, (EDGE + KEPT) * PITCHES) as Float32Array, w * KEPT * PITCHES);
          tensor.dispose();
        };
        await keep(frame!, frames);
        await keep(onset!, onsets);
        x.dispose();
      }
      return {
        rows,
        frames: frames.subarray(0, rows * PITCHES),
        onsets: onsets.subarray(0, rows * PITCHES),
        timeOf: row => (Math.floor(row / KEPT) * STEP + (row % KEPT) * HOP) / RATE,
      };
    },
  };
}
