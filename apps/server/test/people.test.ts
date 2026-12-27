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
let rooms: RoomsService;

beforeEach(() => {
  dealt = [];
  touched = [];
  rooms = new RoomsService({
    deal: async (_themes: unknown, _level: unknown, people: string[]) => (dealt.push(people), { main: [], filler: all }),
    touch: async (used: Used[], people: string[]) => void touched.push({ used, people }),
  } as unknown as WordsService);
});

function sit(name: string, person?: unknown, code?: string, token?: string) {
  const got: ServerMsg[] = [];
  const socket = { OPEN: 1, readyState: 1, send: (text: string) => got.push(JSON.parse(text) as ServerMsg), close: () => {} } as unknown as WebSocket;
  rooms.join(socket, { t: 'join', name, color: 0, avatar: 0, code, person, token } as Extract<ClientMsg, { t: 'join' }>);
  const welcome = got.find((m) => m.t === 'welcome')!;
  return { got, socket, code: welcome.room.code, token: welcome.token };
}

async function start(socket: WebSocket) {
  rooms.handle(socket, { t: 'start' });
  await vi.waitFor(() => expect(touched.length).toBeGreaterThan(0), 20_000);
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
  const visit = (person: string) => rooms.handle(sit('Visita', person, ana.code).socket, { t: 'leave' });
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
