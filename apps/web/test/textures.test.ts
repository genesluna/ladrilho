import type { ClueTurn } from '@ladrilho/shared';
import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clueAtlas, type ClueText } from '../src/scene/textures.ts';

type Point = [x: number, y: number];
type Box = { left: number; top: number; right: number; bottom: number };

const CELL = 384;
const box = (points: Point[]): Box => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
};
const apart = (a: Box, b: Box) =>
  a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

/** Um canvas que só anota onde caiu cada texto e cada seta, já na medida da peça inteira. */
function paper() {
  const texts: Box[] = [];
  const heads: Point[][] = [];
  const arrows: Box[] = [];
  let m = [1, 0, 0, 1, 0, 0];
  const saved: number[][] = [];
  let path: Point[] = [];
  let shaft: Point[] = [];
  let size = 0;
  const at = (x: number, y: number): Point => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ];
  const transform = (a: number, b: number, c: number, d: number, e: number, f: number) => {
    m = [
      m[0] * a + m[2] * b,
      m[1] * a + m[3] * b,
      m[0] * c + m[2] * d,
      m[1] * c + m[3] * d,
      ...at(e, f),
    ];
  };
  const point = (x: number, y: number) => path.push(at(x, y));
  const measureText = (text: string) => ({ width: text.length * size * 0.4 });
  const c = {
    set font(font: string) {
      size = Number(/([\d.]+)px/.exec(font)![1]);
    },
    save: () => saved.push(m),
    restore: () => (m = saved.pop()!),
    transform,
    translate: (x: number, y: number) => transform(1, 0, 0, 1, x, y),
    scale: (x: number, y: number) => transform(x, 0, 0, y, 0, 0),
    beginPath: () => (path = []),
    moveTo: point,
    lineTo: point,
    stroke: () => (shaft = path),
    fill: () => {
      heads.push(path);
      arrows.push(box([...shaft, ...path]));
      shaft = [];
    },
    fillRect: () => {},
    measureText,
    fillText: (text: string, x: number, y: number) => {
      const w = measureText(text).width / 2;
      texts.push(box([at(x - w, y - size * 0.4), at(x + w, y + size * 0.4)]));
    },
  };
  return { c, texts, heads, arrows };
}

function paint(clue: ClueText) {
  const { c, texts, heads, arrows } = paper();
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => c }) });
  clueAtlas({ capabilities: { getMaxAnisotropy: () => 8 } } as THREE.WebGLRenderer, [clue]);
  return { texts, heads, arrows };
}

/** Para onde a ponta aponta: do meio da base ao bico, que é desenhado primeiro. */
function heading([tip, a, b]: Point[]): 'right' | 'down' | 'other' {
  const [dx, dy] = [tip[0] - (a[0] + b[0]) / 2, tip[1] - (a[1] + b[1]) / 2];
  if (dx > 0 && Math.abs(dy) < 1) return 'right';
  return dy > 0 && Math.abs(dx) < 1 ? 'down' : 'other';
}

/** Em que lado da peça a seta está colada: é o da primeira letra. */
function side({ left, top, right, bottom }: Box): string {
  const gaps = { left, top, right: CELL - right, bottom: CELL - bottom };
  return Object.entries(gaps).sort(([, a], [, b]) => a - b)[0][0];
}

describe('setas das dicas', () => {
  afterEach(() => vi.unstubAllGlobals());

  const text = 'Confederação que enfrentou os portugueses';
  /** Cada saída com cada caminho: em que lado a seta fica e para onde a palavra corre. */
  const cases: ['right' | 'down', ClueTurn, side: string, runs: 'right' | 'down'][] = [
    ['right', 'straight', 'right', 'right'],
    ['right', 'bent', 'right', 'down'],
    ['right', 'back', 'top', 'right'],
    ['down', 'straight', 'bottom', 'down'],
    ['down', 'bent', 'bottom', 'right'],
    ['down', 'back', 'left', 'down'],
  ];

  it.each(cases)(
    'saída %s, %s: a seta sai pelo lado %s e aponta para %s',
    (exit, turn, at, runs) => {
      const { heads, arrows } = paint({ [exit]: { text, turn } });
      expect(heads.map(heading)).toEqual([runs]);
      expect(arrows.map(side)).toEqual([at]);
    },
  );

  const turns: ClueTurn[] = ['straight', 'bent', 'back'];
  const pairs = turns.flatMap((right) => turns.map((down) => [right, down] as const));

  it.each(pairs)('com duas dicas (%s e %s), nada se sobrepõe nem sai da peça', (right, down) => {
    const { texts, arrows } = paint({ right: { text, turn: right }, down: { text, turn: down } });
    expect(arrows).toHaveLength(2);
    for (const a of arrows) for (const t of texts) expect(apart(a, t)).toBe(true);
    expect(apart(arrows[0], arrows[1])).toBe(true);
    for (const b of [...arrows, ...texts]) {
      expect(Math.min(b.left, b.top)).toBeGreaterThanOrEqual(0);
      expect(Math.max(b.right, b.bottom)).toBeLessThanOrEqual(CELL);
    }
  });
});
