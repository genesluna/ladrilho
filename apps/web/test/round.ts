import {
  wordCells,
  type ChatMsg,
  type GridView,
  type Player,
  type RoomView,
  type Verdict,
  type WordView,
} from '@ladrilho/shared';
import { vi } from 'vitest';
import { onFx, type Fx } from '../src/game/fx.ts';
import { apply, get, useStore } from '../src/game/store.ts';

// O cliente usa window.setTimeout; aqui não há navegador.
vi.stubGlobal('window', globalThis);

/**
 * Rodada de duas grades. `#` é casa sem letra; a segunda grade começa na casa 30.
 *
 *   # # A # #      # C # #
 *   T E M P O      G A T O
 *   # # O # #      # Ç # #
 *   # T R E M      # A # #
 *   # I # # #
 *   # O # # #
 */
export const GRIDS: GridView[] = [
  { w: 5, h: 6, page: 0, at: 0 },
  { w: 4, h: 4, page: 1, at: 30 },
];
export const WORDS: WordView[] = [
  { id: 0, on: 0, dir: 'A', row: 1, col: 0, len: 5, clue: 'Passa' },
  { id: 1, on: 0, dir: 'D', row: 0, col: 2, len: 4, clue: 'Sentimento' },
  { id: 2, on: 0, dir: 'A', row: 3, col: 1, len: 4, clue: 'Anda nos trilhos' },
  { id: 3, on: 0, dir: 'D', row: 3, col: 1, len: 3, clue: 'Irmão da mãe' },
  { id: 4, on: 1, dir: 'A', row: 1, col: 0, len: 4, clue: 'Mia' },
  { id: 5, on: 1, dir: 'D', row: 0, col: 1, len: 4, clue: 'Perseguição' },
];
export const [TEMPO, AMOR, TREM, TIO, GATO, CACA] = WORDS.map((w) => w.id);
export const cellsOfWord = (id: number) => wordCells(WORDS[id], GRIDS);

export const person = (id: string, color: number, more: Partial<Player> = {}): Player => ({
  id,
  name: id,
  color,
  avatar: color,
  score: 0,
  words: 0,
  assists: 0,
  misses: 0,
  online: true,
  voice: 'off',
  cursor: null,
  ...more,
});
export const ANA = person('ana', 3);
export const BIA = person('bia', 6);

interface Setup {
  /** Letras já escritas, por palavra. */
  written?: Record<number, string>;
  /** Palavras já confirmadas. */
  solved?: Record<number, string>;
  /** Casas reveladas por dica. */
  hinted?: Record<number, string>;
  wrong?: number[];
}

export function room({ written = {}, solved = {}, hinted = {}, wrong = [] }: Setup = {}): RoomView {
  const cells = new Map(
    [...new Set(WORDS.flatMap((w) => cellsOfWord(w.id)))].map((i) => [
      i,
      { i, ch: '', locked: false, color: null as number | null, pen: null as number | null },
    ]),
  );
  for (const [id, text] of Object.entries(written))
    cellsOfWord(+id).forEach(
      (i, k) => text[k] && Object.assign(cells.get(i)!, { ch: text[k], pen: BIA.color }),
    );
  for (const [id, text] of Object.entries(solved))
    cellsOfWord(+id).forEach((i, k) =>
      Object.assign(cells.get(i)!, { ch: text[k], locked: true, color: BIA.color }),
    );
  for (const [i, ch] of Object.entries(hinted))
    Object.assign(cells.get(+i)!, { ch, locked: true, pen: null });
  return {
    code: 'MESA',
    host: 'ana',
    phase: 'playing',
    themes: ['dev'],
    pages: ['inteira', 'dividida'],
    level: 2,
    scenery: 'auto',
    draw: 0,
    allowHints: true,
    allowOpen: true,
    players: [ANA, BIA],
    chat: [],
    game: {
      puzzle: {
        pages: ['inteira', 'dividida'],
        grids: GRIDS,
        themes: ['dev'],
        words: WORDS.map((w) =>
          solved[w.id] ? { ...w, answer: solved[w.id], color: BIA.color } : w,
        ),
      },
      cells: [...cells.values()],
      elapsed: 5000,
      hints: 3,
      wrong,
      vote: null,
    },
  };
}

export const welcome = (view: RoomView = room(), you = 'ana') =>
  apply({ t: 'welcome', you, token: 'x', room: view, ice: [] });

export const right = (word: number, text: string, by: Player = BIA, points = 40): Verdict => ({
  word,
  ok: true,
  text,
  by: by.id,
  name: by.name,
  color: by.color,
  gains: [{ id: by.id, points }],
});
export const bad = (word: number, text: string, by: Player = BIA): Verdict => ({
  word,
  ok: false,
  text,
  by: by.id,
  name: by.name,
  color: by.color,
  gains: [],
});

export const talk = (id: number, kind: ChatMsg['kind'], from: string | null): ChatMsg => ({
  id,
  kind,
  from,
  name: from ?? '',
  color: 0,
  text: 'oi',
});

export const cell = (i: number) => get().game!.cells[i];
export const wordText = (id: number) =>
  cellsOfWord(id)
    .map((i) => cell(i).ch || '_')
    .join('');

export const fx: Fx[] = [];
onFx((e) => fx.push(e));
export const heard = <T extends Fx['t']>(t: T) =>
  fx.filter((e): e is Extract<Fx, { t: T }> => e.t === t);

export function reset() {
  useStore.setState(useStore.getInitialState(), true);
  fx.length = 0;
}
