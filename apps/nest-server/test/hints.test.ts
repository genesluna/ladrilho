import type { ServerMsg } from '@ladrilho/shared';
import { expect, it } from 'vitest';
import { Room } from '../src/game/room.ts';
import { readWords } from '../src/words/files.ts';

const bank = readWords();
const deal = {
  main: bank.dev,
  filler: Object.entries(bank).flatMap(([theme, list]) => (theme === 'dev' ? [] : list)),
};
const options = { t: 'options', themes: ['dev'], pages: ['dividida'], level: 2 } as const;

function table() {
  const sent: ServerMsg[] = [];
  const room = new Room('XKQZ', {
    send: (_, msg) => sent.push(structuredClone(msg)),
    deal: async () => deal,
  });
  room.add('ana', 'Ana');
  room.add('bia', 'Bia');
  const ask = (who: string, allowHints?: unknown) =>
    room.handle(who, {
      ...options,
      themes: [...options.themes],
      pages: [...options.pages],
      allowHints: allowHints as never,
    });
  return { room, sent, ask };
}

it('as letras reveladas começam permitidas, só o anfitrião muda e valor estranho é ignorado', () => {
  const { room, sent, ask } = table();
  expect(room.view().allowHints).toBe(true);
  ask('bia', false);
  expect(room.view().allowHints).toBe(true);
  ask('ana', false);
  expect(sent.at(-1)).toMatchObject({ t: 'options', allowHints: false });
  for (const bad of ['true', 1, null, undefined]) ask('ana', bad);
  expect(room.view().allowHints).toBe(false);
});

it('sem permissão, o servidor não revela letra nem para quem pede direto, e a escolha não muda com a partida em curso', async () => {
  const { room, sent, ask } = table();
  ask('ana', false);
  await room.start();
  const cell = room.view().game!.cells[0].i;
  room.handle('ana', { t: 'hint', cell });
  ask('ana', true);
  room.handle('ana', { t: 'hint', cell });
  expect(room.view()).toMatchObject({ allowHints: false, game: { hints: 0 } });
  expect(sent.some((m) => m.t === 'hint')).toBe(false);
});
