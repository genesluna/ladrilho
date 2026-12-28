import { gridOf, type Dir, type Rating, type WordView } from '@ladrilho/shared';
import { emit } from './fx.ts';
import { send } from './net.ts';
import {
  activeWord,
  cellsOf,
  clearWrong,
  get,
  markPending,
  patchCell,
  player,
  set,
  wordAt,
  type Selection,
} from './store.ts';

/** Letras travadas que o cursor acabou de pular: se a pessoa as digitar, são engolidas. */
let skipped: { ch: string; cell: number }[] = [];

/** Durante a revelação ninguém escreve: a mesa está assistindo. */
const open = () => get().phase === 'playing' && !get().reveal;

export function select(cell: number, dir?: Dir) {
  const { game, sel } = get();
  if (!game?.cells[cell] || !open()) return;
  skipped = [];
  let next: Dir = dir ?? (sel?.cell === cell ? flip(sel.dir) : (sel?.dir ?? 'A'));
  if (!wordAt(game, cell, next)) next = flip(next);
  move({ cell, dir: next });
}

function move(sel: Selection) {
  const old = get().sel;
  if (old?.cell === sel.cell && old.dir === sel.dir) return;
  set({ sel });
  send({ t: 'cursor', ...sel });
}

const flip = (d: Dir): Dir => (d === 'A' ? 'D' : 'A');

/** Vai para a primeira casa vazia da palavra. */
export function openWord(word: WordView) {
  const { game } = get();
  if (!game) return;
  const cells = cellsOf(word);
  select(
    cells.find((i) => !game.cells[i].ch) ?? cells.find((i) => !game.cells[i].locked) ?? cells[0],
    word.dir,
  );
}

export function type(ch: string) {
  const { game, sel } = get();
  const word = activeWord(get());
  if (!game || !sel || !word || !open()) return;
  if (skipped[0]?.ch === ch) return emit({ t: 'nudge', cell: skipped.shift()!.cell });
  skipped = [];
  const cell = game.cells[sel.cell];
  if (cell.locked) emit({ t: 'nudge', cell: sel.cell });
  else if (cell.ch !== ch) {
    markPending(sel.cell);
    patchCell(sel.cell, { ch, pen: player(get().me)?.color ?? 0 });
    clearWrong(sel.cell);
    send({ t: 'set', cell: sel.cell, ch });
    emit({ t: 'place', cell: sel.cell, mine: true });
  }
  const cells = cellsOf(word);
  let k = cells.indexOf(sel.cell) + 1;
  const jumped: typeof skipped = [];
  while (k < cells.length && game.cells[cells[k]].locked)
    jumped.push({ ch: game.cells[cells[k]].ch, cell: cells[k++] });
  if (k < cells.length) {
    move({ cell: cells[k], dir: sel.dir });
  } else {
    const gap = cells.find((i) => !get().game!.cells[i].ch);
    if (gap !== undefined) move({ cell: gap, dir: sel.dir });
  }
  skipped = jumped;
}

export function erase() {
  const { game, sel } = get();
  const word = activeWord(get());
  if (!game || !sel || !word || !open()) return;
  skipped = [];
  const wipe = (i: number) => {
    markPending(i);
    patchCell(i, { ch: '', pen: null });
    clearWrong(i);
    send({ t: 'set', cell: i, ch: '' });
    emit({ t: 'erase', cell: i, mine: true });
  };
  const here = game.cells[sel.cell];
  if (here.ch && !here.locked) return wipe(sel.cell);
  const cells = cellsOf(word);
  for (let k = cells.indexOf(sel.cell) - 1; k >= 0; k--) {
    if (game.cells[cells[k]].locked) continue;
    move({ cell: cells[k], dir: sel.dir });
    if (game.cells[cells[k]].ch) wipe(cells[k]);
    return;
  }
}

export function arrow(dx: number, dy: number) {
  const { game, sel } = get();
  if (!game || !sel) return;
  skipped = [];
  const dir: Dir = dx ? 'A' : 'D';
  // Como nas cruzadas clássicas: primeiro vira a direção, depois anda.
  if (dir !== sel.dir && wordAt(game, sel.cell, dir)) return move({ cell: sel.cell, dir });
  const { w, h, at } = game.puzzle.grids[gridOf(sel.cell, game.puzzle.grids)];
  let c = ((sel.cell - at) % w) + dx;
  let r = Math.floor((sel.cell - at) / w) + dy;
  for (; c >= 0 && c < w && r >= 0 && r < h; c += dx, r += dy)
    if (game.cells[at + r * w + c])
      return move({
        cell: at + r * w + c,
        dir: wordAt(game, at + r * w + c, dir) ? dir : flip(dir),
      });
}

export function turn() {
  const { sel } = get();
  if (sel) select(sel.cell, flip(sel.dir));
}

/** Muda de grade: vai para a primeira palavra em aberto dela. */
export function openGrid(on: number) {
  const words = get().game?.puzzle.words.filter((w) => w.on === on);
  if (words?.length) openWord(words.find((w) => !w.answer) ?? words[0]);
}

const listed = (a: WordView, b: WordView) =>
  a.on - b.on || a.dir.localeCompare(b.dir) || a.id - b.id;

/** Próxima palavra em aberto, na ordem das listas: grade a grade, horizontais e depois verticais. */
export function cycle(step: 1 | -1) {
  const { game } = get();
  if (!game) return;
  const list = [...game.puzzle.words].sort(listed);
  const now = activeWord(get());
  const at = now ? list.findIndex((w) => w.id === now.id) : -1;
  for (let k = 1; k <= list.length; k++) {
    const w = list[(at + step * k + list.length * 2) % list.length];
    if (!w.answer) return openWord(w);
  }
}

/** Tempo para o segundo toque, e o mínimo entre os dois: um toque duplo sem querer não confirma. */
const SURE_MS = 4000;
const TWICE_MS = 350;
let asked = 0;
let unsure: ReturnType<typeof setTimeout> | undefined;

/** Lâmpada e resposta não têm volta: só o segundo toque no mesmo lugar vale. */
function sure(what: 'hint' | 'open', at: number): boolean {
  const old = get().sure;
  const again = old?.what === what && old.at === at;
  if (again && Date.now() - asked < TWICE_MS) return false;
  clearTimeout(unsure);
  asked = Date.now();
  set({ sure: again ? null : { what, at } });
  if (!again) unsure = setTimeout(() => set({ sure: null }), SURE_MS);
  return again;
}

export function reveal() {
  const { game, sel } = get();
  if (!game || !sel || !game.hints || !open()) return;
  const cells = cellsOf(activeWord(get())!);
  const target = game.cells[sel.cell].locked ? cells.find((i) => !game.cells[i].locked) : sel.cell;
  if (target !== undefined && sure('hint', sel.cell)) send({ t: 'hint', cell: target });
}

export function askHelp() {
  const word = activeWord(get());
  if (word && !word.answer) send({ t: 'help', word: word.id });
}

/** Pede à mesa a resposta da palavra; o voto só abre no segundo toque. */
export function peek(word: number) {
  if (open() && sure('open', word)) askOpen(word);
}

/** Ver a resposta de uma palavra em que a mesa travou. */
export function askOpen(word: number) {
  if (open()) send({ t: 'open', word });
}

/** A opinião sobre a dica vai só para o servidor: ninguém na mesa a vê. */
export function rate(word: number, rating: Rating) {
  const given = get().ratings[word];
  // Tocar de novo em "Dica ruim" só reabre a pergunta: o motivo já dado diz mais que o voto sem motivo.
  if (rating === 'ruim' && given && given !== 'boa') return;
  set({ ratings: { ...get().ratings, [word]: rating } });
  send({ t: 'rate', word, rating });
}

export function askCheck() {
  if (open()) send({ t: 'check' });
}
