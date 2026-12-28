import { PROTOCOL, type ClientMsg, type RoomView, type ServerMsg } from '@ladrilho/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from '../src/game/store.ts';
import { ANA, GATO, reset, room, TEMPO, WORDS } from './round.ts';

/** Uma conexão de mentira: guarda o que o cliente envia, e o teste faz o papel do servidor. */
class Socket {
  static readonly OPEN = 1;
  static all: Socket[] = [];
  readyState = 0;
  sent: ClientMsg[] = [];
  onopen = () => {};
  onmessage = (_: { data: string }) => {};
  onclose = (_: { code: number }) => {};
  constructor() {
    Socket.all.push(this);
  }
  send(text: string) {
    this.sent.push(JSON.parse(text) as ClientMsg);
  }
  close() {
    this.readyState = 3;
  }
  /** O servidor aceita a pessoa na mesa. */
  accept(view: RoomView, you = ANA.id) {
    this.readyState = Socket.OPEN;
    this.onopen();
    const msg: ServerMsg = { t: 'welcome', you, token: 'lugar', room: view, ice: [] };
    this.onmessage({ data: JSON.stringify(msg) });
  }
  drop() {
    this.readyState = 3;
    this.onclose({ code: 1006 });
  }
  get rates() {
    return this.sent.filter((m) => m.t === 'rate');
  }
}
const now = () => Socket.all.at(-1)!;

vi.stubGlobal('WebSocket', Socket);
vi.stubGlobal('location', { protocol: 'http:', host: 'mesa' });
vi.stubGlobal('history', { state: null, replaceState: () => {} });
vi.stubGlobal('document', { addEventListener: () => {} });
vi.stubGlobal('addEventListener', () => {});
const { join } = await import('../src/game/net.ts');
const { rate } = await import('../src/game/play.ts');

const solved = { [TEMPO]: 'TEMPO', [GATO]: 'GATO' };

beforeEach(() => {
  vi.useFakeTimers();
  reset();
  Socket.all = [];
  join({ name: 'Ana', color: ANA.color, avatar: ANA.avatar });
  now().accept(room({ solved }));
});

/** A conexão cai e volta, com a mesa como o servidor a mostra na volta. */
function blink(view: RoomView, meanwhile = () => {}, you = ANA.id) {
  now().drop();
  meanwhile();
  vi.advanceTimersByTime(1000);
  now().accept(view, you);
}

describe('aba de outra versão', () => {
  it('diz a versão ao entrar', () => {
    now().onopen();
    expect(now().sent).toContainEqual(expect.objectContaining({ t: 'join', v: PROTOCOL }));
  });

  it('recusada ao voltar, mostra o aviso e para de tentar', () => {
    now().drop();
    vi.advanceTimersByTime(1000);
    const text = 'Recarregue a página.';
    now().onmessage({ data: JSON.stringify({ t: 'error', code: 'outdated', text }) });
    const tries = Socket.all.length;
    vi.advanceTimersByTime(120_000);
    expect(Socket.all.length).toBe(tries);
    expect(get()).toMatchObject({ conn: 'idle', game: null, error: text, outdated: true });
  });
});

describe('voto na dica com a conexão caindo', () => {
  it('dado sem conexão, vai quando ela volta', () => {
    blink(room({ solved }), () => rate(TEMPO, 'confusa'));
    expect(now().rates).toEqual([{ t: 'rate', word: TEMPO, rating: 'confusa' }]);
  });

  it('o que saiu pouco antes da queda vai de novo, porque pode ter se perdido', () => {
    rate(TEMPO, 'errada');
    rate(GATO, 'ruim');
    rate(GATO, 'boa');
    blink(room({ solved }));
    expect(now().rates).toEqual([
      { t: 'rate', word: TEMPO, rating: 'errada' },
      { t: 'rate', word: GATO, rating: 'boa' },
    ]);
  });

  it('vai mesmo se o lugar venceu e a pessoa voltou como outro jogador', () => {
    // No fim da partida o servidor guarda o lugar por um minuto só, e é aí que mais se vota.
    blink(room({ solved }), () => rate(TEMPO, 'confusa'), 'ana-de-novo');
    expect(now().rates).toEqual([{ t: 'rate', word: TEMPO, rating: 'confusa' }]);
  });

  it('não vai para a palavra de outra rodada, que tem o mesmo número', () => {
    const other = room({ solved });
    other.game!.puzzle.words = WORDS.map((w) => ({ ...w, clue: `Outra ${w.id}` }));
    blink(other, () => rate(TEMPO, 'confusa'));
    expect(now().rates).toEqual([]);
    expect(get().ratings).toEqual({});
  });
});
