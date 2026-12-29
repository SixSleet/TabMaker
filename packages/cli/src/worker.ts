import { parentPort, workerData } from 'node:worker_threads';
import { STANDARD_TUNING } from '@tabmaker/core';
import { type Item, systemNamed } from './systems.ts';

const system = systemNamed(workerData as string, STANDARD_TUNING);

parentPort!.on('message', async (item: Item) => {
  try {
    parentPort!.postMessage({ notes: await system(item) });
  } catch (error) {
    parentPort!.postMessage({ error: (error as Error).message });
  }
});
