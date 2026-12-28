import { PROTOCOL, type ClientMsg, type ServerMsg } from '@ladrilho/shared';
import { person } from './person.ts';
import { dropSeat, keepSeat, seatHere, type Seat } from './seat.ts';
import { apply, get, set, stopReveal } from './store.ts';

const url =
  import.meta.env.VITE_WS_URL ??
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

let socket: WebSocket | null = null;
let retry = 0;
let timer = 0;
let identity = { name: '', color: 0, avatar: 0 };
let onSignal: (from: string, data: unknown) => void = () => {};
let onReset: () => void = () => {};

export const bindVoice = (signal: typeof onSignal, reset: typeof onReset) => {
  onSignal = signal;
  onReset = reset;
};

export function send(msg: ClientMsg) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

/**
 * Repete os votos nas dicas desta rodada. O que foi dado sem conexão não saiu, e o de logo antes da queda pode ter se
 * perdido no caminho. O servidor guarda um por pessoa e dica: receber de novo não muda nada.
 */
function repeatRatings() {
  for (const [word, rating] of Object.entries(get().ratings))
    send({ t: 'rate', word: Number(word), rating });
}

export function join(who: typeof identity, code?: string, left?: Seat) {
  identity = who;
  retry = 0;
  set({ error: null });
  const seat = left ?? seatHere();
  open(code, seat && seat.code === code ? seat.token : undefined);
}

/** Volta para a mesa em que esta aba estava antes de recarregar. */
export function resume(who: typeof identity, code: string): boolean {
  if (seatHere()?.code !== code) return false;
  join(who, code);
  return true;
}

export function leave() {
  send({ t: 'leave' });
  dropSeat();
  clearTimeout(timer);
  const old = socket;
  socket = null;
  old?.close();
  onReset();
  stopReveal();
  set({
    conn: 'idle',
    me: '',
    code: '',
    players: [],
    chat: [],
    game: null,
    sel: null,
    phase: 'lobby',
    unread: 0,
    error: null,
    vote: null,
    reveal: null,
  });
}

/** Tenta de novo, cada vez com mais calma. */
function reopen(code?: string, token?: string) {
  timer = window.setTimeout(() => open(code, token), Math.min(8000, 500 * 2 ** retry++));
}

function open(code?: string, token?: string) {
  clearTimeout(timer);
  const old = socket;
  const ws = new WebSocket(url);
  socket = ws;
  old?.close();
  if (get().conn !== 'lost') set({ conn: 'connecting' });

  ws.onopen = () => send({ t: 'join', v: PROTOCOL, code, token, person: person(), ...identity });
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data) as ServerMsg;
    if (msg.t === 'signal') return onSignal(msg.from, msg.data);
    if (msg.t === 'welcome') {
      retry = 0;
      onReset();
      keepSeat({ token: msg.token, code: msg.room.code });
      history.replaceState(history.state, '', `?mesa=${msg.room.code}`);
    }
    apply(msg);
    if (msg.t === 'welcome') repeatRatings();
    if (msg.t === 'error' && msg.code !== 'deal') {
      dropSeat();
      socket = null;
      ws.close();
      stopReveal();
      set({ conn: 'idle', me: '', code: '', game: null, players: [], reveal: null });
    }
  };
  ws.onclose = (e) => {
    if (socket !== ws) return;
    socket = null;
    const seat = seatHere();
    if (e.code === 4001) stopReveal();
    if (e.code === 4001)
      return set({
        conn: 'idle',
        code: '',
        me: '',
        game: null,
        reveal: null,
        error: 'Esta mesa foi aberta em outra janela.',
      });
    if (!get().code || !seat) {
      // Servidor reiniciando ou rede oscilando: insiste um pouco antes de reclamar.
      if (retry < 4) return reopen(code, token);
      return set({
        conn: 'idle',
        error: 'O servidor não respondeu. Confira sua conexão e tente de novo.',
      });
    }
    set({ conn: 'lost' });
    reopen(seat.code, seat.token);
  };
}

window.addEventListener('online', () => {
  const seat = seatHere();
  if (get().conn === 'lost' && seat) open(seat.code, seat.token);
});
