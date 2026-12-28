import { GLAZES, MAX_PLAYERS } from '@ladrilho/shared';
import { expect, it } from 'vitest';
import { Room } from '../src/game/room.ts';

it('a mesa enche com uma cor e um bicho para cada pessoa, mesmo que todas peçam os mesmos', () => {
  expect(GLAZES.length).toBeGreaterThanOrEqual(MAX_PLAYERS);
  const room = new Room('MESA', { send: () => {}, deal: async () => ({ main: [], filler: [] }) });
  for (let i = 0; i < MAX_PLAYERS; i++) {
    expect(room.full).toBe(false);
    room.add(`p${i}`, `P${i}`, 3, 7);
  }
  expect(room.full).toBe(true);
  const { players } = room.view();
  expect(new Set(players.map((p) => p.color)).size).toBe(MAX_PLAYERS);
  expect(new Set(players.map((p) => p.avatar)).size).toBe(MAX_PLAYERS);
});
