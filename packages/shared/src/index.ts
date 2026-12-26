/** Contrato entre cliente e servidor. A solução da grade nunca sai do servidor. */

export type Dir = 'A' | 'D'; // A = horizontal, D = vertical
export type VoiceState = 'off' | 'on' | 'muted';
export type Size = 'curta' | 'media' | 'longa';
export type Phase = 'lobby' | 'playing' | 'finished';

export const MAX_PLAYERS = 8;
export const NAME_MAX = 16;
export const CHAT_MAX = 240;

/** Esmaltes dos jogadores. O índice é o que trafega na rede. */
export const GLAZES = [
  { name: 'Caqui', hex: '#cf4f26' },
  { name: 'Petróleo', hex: '#147a80' },
  { name: 'Mostarda', hex: '#b57a08' },
  { name: 'Ameixa', hex: '#8b3a6e' },
  { name: 'Musgo', hex: '#557a2e' },
  { name: 'Anil', hex: '#3a5bc7' },
  { name: 'Rosa', hex: '#cc4f85' },
  { name: 'Ardósia', hex: '#56636f' },
] as const;

/** Medidas da grade, já contando as casas de dica. */
export const SIZES: Record<Size, { label: string; blurb: string; w: number; h: number; hints: number }> = {
  curta: { label: 'Curta', blurb: 'umas 20 palavras', w: 10, h: 8, hints: 2 },
  media: { label: 'Média', blurb: 'umas 30 palavras', w: 13, h: 10, hints: 3 },
  longa: { label: 'Longa', blurb: 'umas 45 palavras', w: 16, h: 12, hints: 4 },
};

export const THEMES = [
  { id: 'mistura', name: 'Mistura', blurb: 'De tudo, com uma pitada do ofício' },
  { id: 'dev', name: 'Código', blurb: 'De ponteiros a gambiarras' },
  { id: 'qa', name: 'Qualidade', blurb: 'Testes, bugs e paradoxos' },
  { id: 'design', name: 'Design', blurb: 'Tipos, telas e escolas' },
  { id: 'gestao', name: 'Projetos', blurb: 'Leis, ritos e prazos' },
  { id: 'palavras', name: 'Léxico', blurb: 'Vocabulário para esnobar' },
  { id: 'arte', name: 'Arte', blurb: 'Livros, telas e música' },
  { id: 'brasil', name: 'Brasil', blurb: 'Letras, lugares e gente' },
  { id: 'ciencia', name: 'Ciência', blurb: 'Do quark ao quasar' },
  { id: 'natureza', name: 'Natureza', blurb: 'Bichos raros e rochas' },
  { id: 'cozinha', name: 'Cozinha', blurb: 'Técnicas e ingredientes' },
] as const;
/** Temas do ofício: aparecem dosados na Mistura. */
export const CRAFT_THEMES: readonly string[] = ['dev', 'qa', 'design', 'gestao'];
export type ThemeId = (typeof THEMES)[number]['id'];

export interface WordView {
  id: number;
  dir: Dir;
  row: number;
  col: number;
  len: number;
  clue: string;
  /** Preenchidos só depois que a conferência confirma a palavra. */
  answer?: string;
  color?: number;
}

export interface PuzzleView {
  w: number;
  h: number;
  theme: ThemeId;
  words: WordView[];
}

export interface CellView {
  i: number;
  ch: string;
  /** Confirmada ou revelada: não muda mais. */
  locked: boolean;
  /** Esmalte de quem acertou a palavra. */
  color: number | null;
  /** Lápis de quem escreveu a letra. */
  pen: number | null;
}

export interface Player {
  id: string;
  name: string;
  color: number;
  score: number;
  words: number;
  assists: number;
  /** Palpites que a conferência derrubou. */
  misses: number;
  online: boolean;
  voice: VoiceState;
  cursor: { cell: number; dir: Dir } | null;
}

export interface GameView {
  puzzle: PuzzleView;
  cells: CellView[];
  elapsed: number;
  hints: number;
  /** Palavras que a última conferência derrubou e ninguém mexeu ainda. */
  wrong: number[];
  vote: Vote | null;
}

/** Pedido de conferência em aberto. */
export interface Vote {
  ids: string[];
  need: number;
  /** A grade encheu: a conferência acontece sozinha se ninguém mudar nada. */
  full: boolean;
  /** Tempo restante. */
  ms: number;
}

/** Resultado de uma palavra na conferência. */
export interface Verdict {
  word: number;
  ok: boolean;
  /** O que estava escrito, ou a grafia com acentos quando acertaram. */
  text: string;
  /** Quem escreveu a maior parte do palpite. */
  by: string | null;
  name: string;
  color: number;
  gains: { id: string; points: number }[];
}

export interface ChatMsg {
  id: number;
  kind: 'chat' | 'help' | 'event';
  from: string | null;
  name: string;
  color: number;
  text: string;
  word?: number;
}

export interface RoomView {
  code: string;
  host: string;
  phase: Phase;
  theme: ThemeId;
  size: Size;
  players: Player[];
  chat: ChatMsg[];
  game: GameView | null;
}

export type ClientMsg =
  | { t: 'join'; code?: string; name: string; color: number; token?: string }
  | { t: 'leave' }
  | { t: 'options'; theme: ThemeId; size: Size }
  | { t: 'start' }
  | { t: 'lobby' }
  | { t: 'cursor'; cell: number; dir: Dir }
  | { t: 'set'; cell: number; ch: string }
  | { t: 'hint'; cell: number }
  | { t: 'help'; word: number }
  | { t: 'check' }
  | { t: 'chat'; text: string }
  | { t: 'voice'; state: VoiceState }
  | { t: 'signal'; to: string; data: unknown };

export type ServerMsg =
  | { t: 'welcome'; you: string; token: string; room: RoomView; ice: RTCIceServer[] }
  | { t: 'error'; code: 'not-found' | 'full' | 'deal'; text: string }
  | { t: 'player'; player: Player }
  | { t: 'left'; id: string }
  | { t: 'host'; id: string }
  | { t: 'options'; theme: ThemeId; size: Size }
  | { t: 'dealing'; on: boolean }
  | { t: 'game'; game: GameView }
  | { t: 'lobby' }
  | { t: 'cursor'; id: string; cell: number; dir: Dir }
  | { t: 'cell'; cell: number; ch: string; by: string }
  | { t: 'hint'; cell: number; ch: string; by: string; hints: number }
  | { t: 'vote'; vote: Vote | null }
  | { t: 'verdict'; items: Verdict[] }
  | { t: 'finished'; elapsed: number }
  | { t: 'help'; word: number; by: string }
  | { t: 'chat'; msg: ChatMsg }
  | { t: 'signal'; from: string; data: unknown };

/** Linha do ranking: o acumulado de uma pessoa, reconhecida pelo nome. */
export interface RankRow {
  name: string;
  color: number;
  matches: number;
  wins: number;
  points: number;
  words: number;
  misses: number;
}

/** Casa que guarda a dica: logo antes da primeira letra. */
export function clueCell(w: Pick<WordView, 'row' | 'col' | 'dir'>, width: number): number {
  return w.row * width + w.col - (w.dir === 'A' ? 1 : width);
}

/** Tira acentos e cedilha: na grade, "AÇAÍ" vira "ACAI". */
export function plain(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
}

export function wordCells(w: Pick<WordView, 'row' | 'col' | 'dir' | 'len'>, width: number): number[] {
  const step = w.dir === 'A' ? 1 : width;
  const start = w.row * width + w.col;
  return Array.from({ length: w.len }, (_, k) => start + k * step);
}
