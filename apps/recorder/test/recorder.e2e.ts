import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, devices, expect, type Page, test } from '@playwright/test';
import { decodeWav, encodeWav } from '../../../packages/core/src/index.ts';
import { syntheticPlucks } from '../../../packages/core/test/synthetic.ts';

/** Opens the page on an iPhone-sized screen whose microphone hears `sound`. SYNTHETIC sound: this checks the page, not accuracy. */
async function withMicrophone(sound: Float32Array | 'denied', baseURL: string, use: (page: Page) => Promise<void>) {
  const file = join(mkdtempSync(join(tmpdir(), 'tabmaker-mic-')), 'synthetic.wav');
  if (sound !== 'denied') writeFileSync(file, encodeWav(sound, 48000));
  const browser = await chromium.launch({
    args: sound === 'denied' ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream=deny'] : ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}%noloop`],
  });
  const { defaultBrowserType: _, ...phone } = devices['iPhone 14'];
  const page = await browser.newPage({ ...phone, baseURL });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        (window as unknown as { audio: AudioContext }).audio = this;
      }
    };
  });
  await page.goto('/');
  await use(page);
  expect(errors).toEqual([]);
  await browser.close();
}

const plucks = syntheticPlucks([40, 45, 50].map((midi, i) => ({ midi, onset: 2.6 + i * 0.9, length: 0.85 })), 12);
const record = async (page: Page, ms: number) => {
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByText('Stay quiet')).toBeVisible();
  await expect(page.getByText('Play', { exact: true })).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(ms);
};

test('records a take and saves it under the right name, with what the browser did to the sound', async ({ baseURL }) => {
  await withMicrophone(plucks, baseURL!, async page => {
    await page.getByLabel('Sire X6').check();
    await page.getByLabel('Take').selectOption('d01');
    await expect(page.getByRole('img', { name: /61 notes/ })).toBeVisible();
    await record(page, 3500);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('No problems found')).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save' }).click();
    expect((await download).suggestedFilename()).toBe('x6-d01.wav');
    const { samples, sampleRate, comment } = decodeWav(readFileSync(await (await download).path()));
    expect(samples.length / sampleRate).toBeGreaterThan(5);
    expect(samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0)).toBeGreaterThan(0.1);
    expect(JSON.parse(comment!).track).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    await expect(page.getByLabel('Take').locator('option[value=d01]')).toContainText('saved');
  });
});

test('remembers the guitar and the saved takes, per guitar', async ({ baseURL }) => {
  await withMicrophone(plucks, baseURL!, async page => {
    await page.evaluate(() => localStorage.setItem('saved', JSON.stringify(['acoustic-t00'])));
    await page.reload();
    await expect(page.getByLabel('Take').locator('option[value=t00]')).toContainText('saved');
    await page.getByLabel('Sire X6').check();
    await expect(page.getByLabel('Take').locator('option[value=t00]')).not.toContainText('saved');
    await page.reload();
    await expect(page.getByLabel('Sire X6')).toBeChecked();
  });
});

test('a silent microphone never produces a file', async ({ baseURL }) => {
  await withMicrophone(new Float32Array(48000 * 10), baseURL!, async page => {
    await record(page, 500);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('There is no sound in this take')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Record again' })).toBeVisible();
  });
});

test('when the phone takes the audio away, recording stops and says so', async ({ baseURL }) => {
  await withMicrophone(plucks, baseURL!, async page => {
    await record(page, 1500);
    await page.evaluate(() => (window as unknown as { audio: AudioContext }).audio.suspend());
    await expect(page.getByText('The sound stops partway')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  });
});

test('if the audio engine never starts, the page says so and can be tried again', async ({ baseURL }) => {
  await withMicrophone(plucks, baseURL!, async page => {
    await page.evaluate(() => { AudioContext.prototype.resume = () => new Promise(() => {}); });
    await page.getByRole('button', { name: 'Record', exact: true }).click();
    await expect(page.getByText(/did not start.*Tap Record again/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Record', exact: true })).toBeEnabled();
  });
});

test('clipped sound is reported, but can be kept', async ({ baseURL }) => {
  await withMicrophone(plucks.map(v => Math.max(-1, Math.min(1, v * 5))), baseURL!, async page => {
    await record(page, 3000);
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByText('distorted because it was too loud')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
  });
});

for (const [name, width, height] of [['upright', 390, 664], ['sideways', 750, 340]] as const) {
  test(`while recording with the phone ${name}, every script is visible without scrolling`, async ({ baseURL }) => {
    await withMicrophone(plucks, baseURL!, async page => {
      await page.setViewportSize({ width, height });
      for (const take of ['d04', 'pairs-a']) {
        await page.getByLabel('Take').selectOption(take);
        await record(page, 100);
        const tab = (await page.getByRole('img').boundingBox())!;
        const footer = (await page.locator('footer').boundingBox())!;
        expect(tab.y).toBeGreaterThanOrEqual(0);
        expect(tab.y + tab.height).toBeLessThanOrEqual(footer.y + 1);
        await page.getByRole('button', { name: 'Stop' }).click();
      }
    });
  });
}

test('without microphone permission it explains how to allow it', async ({ baseURL }) => {
  await withMicrophone('denied', baseURL!, async page => {
    await page.getByRole('button', { name: 'Record', exact: true }).click();
    await expect(page.getByText(/not allowed to use the microphone/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Record', exact: true })).toBeVisible();
  });
});

test('every take fits the width of the phone', async ({ baseURL }) => {
  await withMicrophone(plucks, baseURL!, async page => {
    for (const take of await page.getByLabel('Take').locator('option').evaluateAll(all => all.map(o => (o as HTMLOptionElement).value))) {
      await page.getByLabel('Take').selectOption(take);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
  });
});
