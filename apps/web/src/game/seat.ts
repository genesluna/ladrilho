import { kept, read, tab } from './kept.ts';

/** O lugar desta pessoa na mesa, para voltar a ele depois de recarregar ou de fechar o jogo. */
export interface Seat {
  token: string;
  code: string;
}
interface Kept extends Seat {
  at: number;
}

const KEY = 'ladrilho.token';
const LAST = 'ladrilho.mesa';
/** O servidor guarda o lugar e os pontos por este tempo durante a partida (`GRACE`, em rooms.service.ts). */
const FRESH = 5 * 60_000;
/** Depois disso a mesa lembrada já não interessa. */
const STALE = 12 * 3600_000;

/** Guardado por aba: cada uma é um jogador, e recarregar a página mantém o lugar. */
export const seatHere = () => read<Seat>(tab, KEY);

let release = () => {};

export function keepSeat(seat: Seat) {
  tab.set(KEY, JSON.stringify(seat));
  kept.set(LAST, JSON.stringify({ ...seat, at: Date.now() } satisfies Kept));
  // Enquanto esta aba viver, outra da mesma máquina sabe que o lugar tem dono.
  release();
  void navigator.locks?.request(
    KEY + seat.token,
    () => new Promise<void>((done) => (release = done)),
  );
}

export function dropSeat() {
  const seat = seatHere();
  tab.remove(KEY);
  if (seat && read<Kept>(kept, LAST)?.token === seat.token) kept.remove(LAST);
  release();
}

/** Renova a hora do lugar: ao sair da tela pode não haver outra chance. */
function touchSeat() {
  const seat = seatHere();
  if (seat && read<Kept>(kept, LAST)?.token === seat.token)
    kept.set(LAST, JSON.stringify({ ...seat, at: Date.now() } satisfies Kept));
}
window.addEventListener('pagehide', touchSeat);
document.addEventListener('visibilitychange', () => document.hidden && touchSeat());

/**
 * O lugar deixado por um jogo que foi fechado sem sair da mesa. `fresh` diz se ele ainda deve estar guardado.
 * No computador, uma aba aberta com esse lugar é outra pessoa. No celular é a mesma, com o jogo antigo esquecido ao fundo.
 */
export async function seatLeft(phone: boolean): Promise<(Seat & { fresh: boolean }) | null> {
  const last = read<Kept>(kept, LAST);
  if (!last || Date.now() - last.at > STALE) return null;
  if (!phone) {
    const held = (await navigator.locks?.query())?.held;
    if (!held || held.some((l) => l.name === KEY + last.token)) return null;
  }
  return { token: last.token, code: last.code, fresh: Date.now() - last.at < FRESH };
}
