import type { ClientMsg, ServerMsg } from '@ladrilho/shared';
import { apply, get, set } from './store.ts';

const TOKEN = 'ladrilho.token';
const url = import.meta.env.VITE_WS_URL ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

let socket: WebSocket | null = null;
let retry = 0;
let timer = 0;
let identity = { name: '', color: 0 };
let onSignal: (from: string, data: unknown) => void = () => {};
let onReset: () => void = () => {};

export const bindVoice = (signal: typeof onSignal, reset: typeof onReset) => {
  onSignal = signal;
  onReset = reset;
};

export function send(msg: ClientMsg) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

interface Saved { token: string; code: string }
// sessionStorage: cada aba é um jogador, e recarregar a página mantém o lugar.
const saved = (): Saved | null => JSON.parse(sessionStorage.getItem(TOKEN) ?? 'null');

export function join(name: string, color: number, code?: string) {
  identity = { name, color };
  set({ error: null });
  const seat = saved();
  open(code, seat && seat.code === code ? seat.token : undefined);
}

/** Volta para a mesa em que esta aba estava antes de recarregar. */
export function resume(name: string, color: number, code: string): boolean {
  if (saved()?.code !== code) return false;
  join(name, color, code);
  return true;
}

export function leave() {
  send({ t: 'leave' });
  sessionStorage.removeItem(TOKEN);
  clearTimeout(timer);
  const old = socket;
  socket = null;
  old?.close();
  onReset();
  set({ conn: 'idle', me: '', code: '', players: [], chat: [], game: null, sel: null, phase: 'lobby', unread: 0, error: null, vote: null, reveal: null });
  history.replaceState(null, '', location.pathname);
}

function open(code?: string, token?: string) {
  clearTimeout(timer);
  const old = socket;
  const ws = new WebSocket(url);
  socket = ws;
  old?.close();
  if (get().conn !== 'lost') set({ conn: 'connecting' });

  ws.onopen = () => send({ t: 'join', code, token, ...identity });
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data) as ServerMsg;
    if (msg.t === 'signal') return onSignal(msg.from, msg.data);
    if (msg.t === 'welcome') {
      retry = 0;
      onReset();
      sessionStorage.setItem(TOKEN, JSON.stringify({ token: msg.token, code: msg.room.code } satisfies Saved));
      history.replaceState(null, '', `?mesa=${msg.room.code}`);
    }
    apply(msg);
    if (msg.t === 'error' && msg.code !== 'deal') {
      sessionStorage.removeItem(TOKEN);
      socket = null;
      ws.close();
      set({ conn: 'idle', me: '', code: '', game: null, players: [] });
    }
  };
  ws.onclose = (e) => {
    if (socket !== ws) return;
    socket = null;
    const seat = saved();
    if (e.code === 4001) return set({ conn: 'idle', code: '', me: '', game: null, error: 'Esta mesa foi aberta em outra janela.' });
    if (!get().code || !seat) return set({ conn: 'idle', error: 'Não foi possível falar com o servidor. Tente de novo.' });
    set({ conn: 'lost' });
    timer = window.setTimeout(() => open(seat.code, seat.token), Math.min(8000, 500 * 2 ** retry++));
  };
}

window.addEventListener('online', () => {
  const seat = saved();
  if (get().conn === 'lost' && seat) open(seat.code, seat.token);
});
