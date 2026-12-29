import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Note } from '@tabmaker/core';
import type { Item } from './systems.ts';

/** Runs a system on every item, several at a time, and returns the results in the items' order. */
export async function runAll(system: string, items: readonly Item[]): Promise<Note[][]> {
  const results: Note[][] = [];
  const queue = items.map((item, i) => ({ item, i }));
  const workers = Array.from({ length: Math.min(4, availableParallelism(), items.length) }, () => new Worker(new URL('./worker.ts', import.meta.url), { workerData: system }));
  try {
    await Promise.all(workers.map(worker => new Promise<void>((resolve, reject) => {
      let current = queue.shift();
      worker.on('error', reject);
      worker.on('message', (answer: { notes: Note[] } | { error: string }) => {
        if ('error' in answer) return reject(new Error(`${current!.item.id}: ${answer.error}`));
        results[current!.i] = answer.notes;
        current = queue.shift();
        if (current) worker.postMessage(current.item);
        else resolve();
      });
      if (current) worker.postMessage(current.item);
      else resolve();
    })));
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
  return results;
}
