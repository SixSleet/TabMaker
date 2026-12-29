import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { NoteModelFiles } from '../src/note-model.ts';

const require = createRequire(import.meta.url);

/** The network and the WASM engine from node_modules, for tests and the harness. The app fetches the same files. */
export function noteModelFiles(): NoteModelFiles {
  const folder = join(dirname(require.resolve('@spotify/basic-pitch/package.json')), 'model');
  return {
    model: JSON.parse(readFileSync(join(folder, 'model.json'), 'utf8')) as NoteModelFiles['model'],
    weights: new Uint8Array(readFileSync(join(folder, 'group1-shard1of1.bin'))).buffer,
    wasmFolder: `${dirname(require.resolve('@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm'))}/`,
  };
}
