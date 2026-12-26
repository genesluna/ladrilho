import type { Dir } from '@ladrilho/shared';

/** Efeitos momentâneos, que não fazem parte do estado: animações, sons e avisos na mesa. */
export type Fx =
  | { t: 'place'; cell: number; mine: boolean }
  | { t: 'erase'; cell: number; mine: boolean }
  | { t: 'solve'; cells: number[]; color: number; points: number; mine: boolean; quick: boolean }
  | { t: 'wrong'; cells: number[]; mine: boolean }
  | { t: 'suspense' }
  | { t: 'vote' }
  | { t: 'hint'; cell: number }
  | { t: 'help'; cells: number[]; color: number }
  | { t: 'nudge'; cell: number }
  /** Alguém brincou com uma peça fora da partida. */
  | { t: 'touch'; cell: number; note: number }
  /** Peças que pousaram juntas na chegada do tabuleiro. */
  | { t: 'land'; count: number; note: number }
  /** Um segredo da tela inicial: o nome do jogo tocado em ordem ou, em grande, todas as letras. */
  | { t: 'party'; big: boolean }
  /** O navegador liberou o som depois de o tabuleiro ter chegado mudo. */
  | { t: 'wake' }
  | { t: 'finish' }
  /** A página fechou e a próxima está a caminho. */
  | { t: 'page' }
  | { t: 'arrive' }
  | { t: 'depart' }
  | { t: 'message' }
  | { t: 'step'; dir: Dir };

const listeners = new Set<(fx: Fx) => void>();
export const emit = (fx: Fx) => listeners.forEach((l) => l(fx));
export function onFx(l: (fx: Fx) => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Intervalo entre letras na onda de uma palavra resolvida; som e imagem usam o mesmo. */
export const WAVE = 0.07;
/** Duração da festa grande da tela inicial, em segundos. */
export const PARTY = 8.6;
