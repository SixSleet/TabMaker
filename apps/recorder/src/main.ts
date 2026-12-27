import { CLIP_MESSAGES, checkClip, encodeWav, parseTab, type RecordingTake, STANDARD_TUNING, TAKES } from '@tabmaker/core';
import { type Capture, type Recording, startCapture } from './capture.ts';
import { drawTab } from './tab-view.ts';

const SILENT_START_S = 2;
const scripts = import.meta.glob<string>('../../../evaluation/scripts/*.txt', { query: '?raw', import: 'default', eager: true });

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const takeSelect = byId<HTMLSelectElement>('take');
const status = byId('status');
const level = byId<HTMLMeterElement>('level');
const result = byId('result');
const playback = byId<HTMLAudioElement>('playback');
const recordButton = byId<HTMLButtonElement>('record');
const saveButton = byId<HTMLButtonElement>('save');
const sideways = matchMedia('(orientation: landscape)');
const guitars = [...document.querySelectorAll<HTMLInputElement>('input[name=guitar]')];

type State = 'idle' | 'waiting' | 'playing' | 'stopped' | 'failed';
let capture: Capture | undefined;
let timer = 0;
let file: File | undefined;

const show = (state: State, text: string) => {
  document.body.dataset['state'] = state;
  status.textContent = text;
};
const guitar = () => guitars.find(g => g.checked)!.value;
const take = (): RecordingTake => TAKES.find(t => t.id === takeSelect.value)!;
const savedTakes = () => new Set(JSON.parse(localStorage.getItem('saved') ?? '[]') as string[]);

function notesOf({ id, positions }: RecordingTake) {
  const script = scripts[`../../../evaluation/scripts/${id}.txt`];
  return positions ?? (script ? parseTab(script, STANDARD_TUNING) : []);
}

function listTakes(): void {
  const saved = savedTakes();
  const chosen = takeSelect.value;
  takeSelect.replaceChildren(...[...new Set(TAKES.map(t => t.group))].map(label => {
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(...TAKES.filter(t => t.group === label).map(t => new Option(`${t.id}, ${t.title}${saved.has(`${guitar()}-${t.id}`) ? ' (saved)' : ''}`, t.id)));
    return group;
  }));
  takeSelect.value = chosen || TAKES[0]!.id;
}

/** Twice as many notes per row when the phone lies on its side, so that a take still fits without scrolling. */
function showTab(): void {
  const { perRow, barEvery } = take();
  const notes = notesOf(take());
  const rows = notes.length / perRow;
  byId('tab').replaceChildren(...(notes.length ? [drawTab(notes, sideways.matches && rows > 1 ? perRow * 2 : perRow, barEvery)] : []));
}

function showTake(): void {
  byId('instructions').textContent = take().instructions;
  showTab();
  discard();
  show('idle', '');
}

function discard(): void {
  if (playback.src) URL.revokeObjectURL(playback.src);
  playback.removeAttribute('src');
  file = undefined;
  result.hidden = true;
  saveButton.hidden = true;
  recordButton.textContent = 'Record';
}

function explain(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'This page is not allowed to use the microphone. On iPhone: tap the page menu in the address bar, then Website Settings, then set Microphone to Allow.';
  if (name === 'NotFoundError') return 'No microphone was found.';
  return `The microphone did not start: ${error instanceof Error ? error.message : String(error)}`;
}

async function start(): Promise<void> {
  discard();
  recordButton.disabled = true;
  try {
    capture = await startCapture(peak => { level.value = Math.max(peak, level.value * 0.85); }, stop);
  } catch (error) {
    show('failed', explain(error));
    return;
  } finally {
    recordButton.disabled = false;
  }
  recordButton.textContent = 'Stop';
  show('waiting', 'Stay quiet');
  timer = window.setTimeout(() => show('playing', 'Play'), SILENT_START_S * 1000);
}

function stop(): void {
  clearTimeout(timer);
  const recording = capture?.stop();
  capture = undefined;
  level.value = 0;
  if (recording) review(recording);
}

function review({ samples, sampleRate, track, interrupted }: Recording): void {
  const { problems, ...measured } = checkClip(samples, sampleRate);
  const silent = problems.some(p => p.kind === 'silent');
  const cutOff = interrupted || problems.some(p => p.kind === 'interrupted');
  const messages = cutOff ? [CLIP_MESSAGES.interrupted] : problems.map(p => p.message);
  const active = Object.entries({ 'echo cancellation': track.echoCancellation, 'noise suppression': track.noiseSuppression, 'automatic volume': track.autoGainControl });
  for (const [name, on] of active) if (on) messages.push(`The browser kept ${name} on, which changes the sound. Tell me before you record more.`);

  const usable = !silent && !cutOff;
  if (usable) {
    const comment = JSON.stringify({ track, measured, browser: navigator.userAgent, recorded: new Date().toISOString() });
    file = new File([encodeWav(samples, sampleRate, comment) as Uint8Array<ArrayBuffer>], `${guitar()}-${take().id}.wav`, { type: 'audio/wav' });
    playback.src = URL.createObjectURL(file);
  }
  byId('problems').replaceChildren(...(messages.length ? messages : ['No problems found']).map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  playback.hidden = !usable;
  saveButton.hidden = !usable;
  result.hidden = false;
  recordButton.textContent = 'Record again';
  const seconds = Math.round(samples.length / sampleRate);
  show(usable ? 'stopped' : 'failed', usable ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} recorded` : 'Nothing to save');
}

async function save(): Promise<void> {
  if (!file) return;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if ((error as DOMException).name === 'AbortError') return; // closed without choosing
      throw error;
    }
  } else {
    const link = document.createElement('a');
    link.href = playback.src;
    link.download = file.name;
    link.click();
  }
  localStorage.setItem('saved', JSON.stringify([...savedTakes().add(file.name.replace('.wav', ''))]));
  listTakes();
  status.textContent = `Saved ${file.name}`;
}

const lastGuitar = localStorage.getItem('guitar');
for (const g of guitars) {
  if (g.value === lastGuitar) g.checked = true;
  g.addEventListener('change', () => {
    localStorage.setItem('guitar', guitar());
    listTakes();
    showTake();
  });
}
takeSelect.addEventListener('change', showTake);
sideways.addEventListener('change', showTab);
recordButton.addEventListener('click', () => (capture ? stop() : void start()));
saveButton.addEventListener('click', () => void save());
listTakes();
showTake();
