import type { Position } from '@tabmaker/core';

const NS = 'http://www.w3.org/2000/svg';
const COLUMN = 24;
const LINE = 17;
const LEFT = 20;
const NAMES = ['E', 'B', 'G', 'D', 'A', 'E'];
/** Real gauges of a 10-46 set scaled to pixels, so the thick line is the thick string. */
const THICKNESS = [0.7, 0.9, 1.15, 1.7, 2.3, 3];

function add(parent: Element, name: string, attributes: Record<string, string | number>, text = ''): void {
  const element = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  element.textContent = text;
  parent.append(element);
}

/** Draws TAB as one picture, `perRow` notes to a row, wide enough to read from behind a guitar. */
export function drawTab(positions: readonly Position[], perRow: number, barEvery = Infinity): SVGSVGElement {
  const rows = Math.ceil(positions.length / perRow);
  const width = LEFT + perRow * COLUMN + 4;
  const rowHeight = 6 * LINE + 14;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${rows * rowHeight}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `TAB, ${positions.length} notes: ${positions.map(p => `string ${p.string} fret ${p.fret}`).join(', ')}`);
  for (let row = 0; row < rows; row++) {
    const y = (string: number) => row * rowHeight + 10 + (string - 1) * LINE;
    NAMES.forEach((name, i) => {
      add(svg, 'text', { x: 6, y: y(i + 1), class: 'string-name' }, name);
      add(svg, 'line', { x1: LEFT, x2: width - 2, y1: y(i + 1), y2: y(i + 1), 'stroke-width': THICKNESS[i]! });
    });
    for (let bar = barEvery; bar <= perRow; bar += barEvery) {
      add(svg, 'line', { x1: LEFT + bar * COLUMN, x2: LEFT + bar * COLUMN, y1: y(1), y2: y(6), 'stroke-width': 1.5 });
    }
    positions.slice(row * perRow, (row + 1) * perRow).forEach(({ string, fret }, i) => {
      add(svg, 'text', { x: LEFT + (i + 0.5) * COLUMN, y: y(string), class: 'fret' }, String(fret));
    });
  }
  return svg;
}
