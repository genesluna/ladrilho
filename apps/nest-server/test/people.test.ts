import type { Entry } from '@ladrilho/engine';
import type { ClientMsg, ServerMsg } from '@ladrilho/shared';
import type { WebSocket } from 'ws';
import { beforeEach, expect, it, vi } from 'vitest';
import { RoomsService } from '../src/game/rooms.service.ts';
import type { Used } from '../src/game/room.ts';
import { readWords } from '../src/words/files.ts';
import type { WordsService } from '../src/words/words.service.ts';

const ANA = 'a'.repeat(32);
const BIA = 'b'.repeat(32);

const all: Entry[] = Object.values(readWords()).flat();
let dealt: string[][];
let touched: { used: Used[]; people: string[] }[];
let votes: { person: string; rating: string }[];
let rooms: RoomsService;

beforeEach(() => {
  dealt = [];
  touched = [];
  votes = [];
  rooms = new RoomsService({
    deal: async (_themes: unknown, _level: unknown, people: string[]) => (
      dealt.push(people),
      { main: [], filler: all }
    ),
    touch: async (used: Used[], people: string[]) => void touched.push({ used, people }),
    opened: async () => {},
    rate: async (person: string, _word: Used, _themes: unknown, rating: string) =>
      void votes.push({ person, rating }),
  } as unknown as WordsService);
});

function dial(readyState = 1) {
  const got: ServerMsg[] = [];
  const socket = {
    OPEN: 1,
    readyState,
    send: (text: string) => got.push(JSON.parse(text) as ServerMsg),
    close: () => {},
  } as unknown as WebSocket;
  return { got, socket };
}

function sit(name: string, person?: unknown, code?: string, token?: string) {
  const { got, socket } = dial();
  rooms.join(socket, { t: 'join', name, color: 0, avatar: 0, code, person, token } as Extract<
    ClientMsg,
    { t: 'join' }
  >);
  const welcome = got.find((m) => m.t === 'welcome')!;
  return { got, socket, code: welcome.room.code, token: welcome.token };
}

async function start(socket: WebSocket) {
  const before = touched.length;
  rooms.handle(socket, { t: 'start' });
  await vi.waitFor(() => expect(touched.length).toBeGreaterThan(before), 20_000);
}

async function again(socket: WebSocket) {
  rooms.handle(socket, { t: 'lobby' });
  await start(socket);
}

it('o sorteio e o descanso recebem o código de quem está na mesa, sem repetir o de duas abas', async () => {
  const ana = sit('Ana', ANA);
  sit('Ana de novo', ANA, ana.code);
  sit('Bia', BIA, ana.code);
  sit('Outra mesa', 'c'.repeat(32));
  await start(ana.socket);
  expect(dealt).toEqual([[ANA, BIA]]);
  expect(touched).toHaveLength(1);
  expect(touched[0].people).toEqual([ANA, BIA]);
  expect(touched[0].used.length).toBeGreaterThan(40);
});

it('quem entra no meio passa a ter visto o que já está na mesa', async () => {
  const ana = sit('Ana', ANA);
  await start(ana.socket);
  sit('Bia', BIA, ana.code);
  expect(touched).toHaveLength(2);
  expect(touched[1]).toEqual({ used: touched[0].used, people: [BIA] });
});

it('entrar e sair em laço com códigos novos não enche o histórico, e quem já entrou continua contando', async () => {
  const ana = sit('Ana', ANA);
  await start(ana.socket);
  const visit = (person: string) =>
    rooms.handle(sit('Visita', person, ana.code).socket, { t: 'leave' });
  visit(BIA);
  for (let k = 0; k < 200; k++) visit(String(k).padStart(32, '0'));
  expect(new Set(touched.flatMap((t) => t.people)).size).toBeLessThan(60);
  touched.length = 0;
  visit(BIA);
  expect(touched.map((t) => t.people)).toEqual([[BIA]]);
});

it('a página que abre enquanto a pessoa está sem conexão só conta como vista quando ela volta', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  rooms.drop(bia.socket);
  await start(ana.socket);
  expect(dealt).toEqual([[ANA, BIA]]);
  expect(touched.map((t) => t.people)).toEqual([[ANA]]);
  const back = sit('Bia', BIA, ana.code, bia.token);
  expect(touched[1]).toEqual({ used: touched[0].used, people: [BIA] });
  rooms.drop(back.socket);
  sit('Bia', BIA, ana.code, bia.token);
  expect(touched).toHaveLength(2);
});

it('a página que abre com a conexão se fechando não foi enviada, e também só conta quando a pessoa volta', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  // O navegador já pediu para fechar, e o servidor ainda não terminou de fechar.
  Object.assign(bia.socket, { readyState: 2 });
  const got = bia.got.length;
  await start(ana.socket);
  expect(bia.got).toHaveLength(got);
  expect(touched.map((t) => t.people)).toEqual([[ANA]]);
  rooms.drop(bia.socket);
  sit('Bia', BIA, ana.code, bia.token);
  expect(touched[1]).toEqual({ used: touched[0].used, people: [BIA] });
});

it('quem entra ou volta com a conexão já se fechando não ganha lugar nem histórico, e pode tentar de novo', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  rooms.drop(bia.socket);
  await start(ana.socket);
  const ask = (more: object) => {
    const { got, socket } = dial(2);
    rooms.join(socket, {
      t: 'join',
      name: 'Alguém',
      color: 0,
      avatar: 0,
      code: ana.code,
      ...more,
    } as Extract<ClientMsg, { t: 'join' }>);
    expect(got).toEqual([]);
  };
  ask({ person: 'c'.repeat(32) });
  ask({ person: BIA, token: bia.token });
  expect(touched.map((t) => t.people)).toEqual([[ANA]]);
  const back = sit('Bia', BIA, ana.code, bia.token);
  expect(back.got.find((m) => m.t === 'welcome')!.room.players).toHaveLength(2);
  expect(touched[1]).toEqual({ used: touched[0].used, people: [BIA] });
});

it('quem perde uma rodada e volta na seguinte só viu a que está na mesa', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  rooms.drop(bia.socket);
  await start(ana.socket);
  await again(ana.socket);
  sit('Bia', BIA, ana.code, bia.token);
  expect(touched.map((t) => t.people)).toEqual([[ANA], [ANA], [BIA]]);
  expect(touched[2].used).toEqual(touched[1].used);
  expect(touched[2].used).not.toEqual(touched[0].used);
});

it('quem não volta a tempo não viu a página e deixa de pesar no sorteio', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  await start(ana.socket);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    rooms.drop(bia.socket);
    await again(ana.socket);
    vi.advanceTimersByTime(5 * 60_000);
  } finally {
    vi.useRealTimers();
  }
  await again(ana.socket);
  expect(dealt).toEqual([[ANA, BIA], [ANA, BIA], [ANA]]);
  expect(touched.map((t) => t.people)).toEqual([[ANA, BIA], [ANA], [ANA]]);
});

it('quem saiu da mesa não pesa no próximo sorteio', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  rooms.handle(bia.socket, { t: 'leave' });
  await start(ana.socket);
  expect(dealt).toEqual([[ANA]]);
});

it('código ausente ou estranho vira um só deste lugar', async () => {
  const ana = sit('Ana', "x'; drop table words");
  sit('Bia', undefined, ana.code);
  sit('Caio', { length: 32 }, ana.code);
  await start(ana.socket);
  expect(new Set(dealt[0]).size).toBe(3);
  for (const person of dealt[0]) expect(person).toMatch(/^[0-9a-f]{32}$/);
});

it('o código de uma pessoa não chega a ninguém', async () => {
  const ana = sit('Ana', ANA);
  const bia = sit('Bia', BIA, ana.code);
  await start(ana.socket);
  const sent = JSON.stringify([ana.got, bia.got]);
  expect(sent).not.toContain(ANA);
  expect(sent).not.toContain(BIA);
});

it('o voto na dica leva o código de quem votou, e trocá-lo em laço não enche o banco', async () => {
  const ana = sit('Ana', ANA);
  await start(ana.socket);
  // Sozinha na mesa, o voto dela é a maioria.
  rooms.handle(ana.socket, { t: 'open', word: 0 });
  const vote = (socket: WebSocket, rating: 'boa' | 'errada') =>
    rooms.handle(socket, { t: 'rate', word: 0, rating });
  vote(ana.socket, 'errada');
  expect(votes).toEqual([{ person: ANA, rating: 'errada' }]);
  for (let k = 0; k < 200; k++) {
    const { socket } = sit('Visita', String(k).padStart(32, '0'), ana.code);
    vote(socket, 'boa');
    rooms.handle(socket, { t: 'leave' });
  }
  expect(votes.length).toBeLessThan(60);
  vote(ana.socket, 'boa');
  expect(votes.at(-1)).toEqual({ person: ANA, rating: 'boa' });
});
