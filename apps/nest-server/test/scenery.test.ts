import {
  fitting,
  SCENERIES,
  sceneryOf,
  type Scenery,
  type ServerMsg,
  type ThemeId,
} from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';
import { Room } from '../src/game/room.ts';

const list: Scenery[] = [
  { id: 'padrao', name: 'Padrão', themes: [] },
  { id: 'a', name: 'A', themes: ['geografia', 'natureza'] },
  { id: 'b', name: 'B', themes: ['dev', 'qa'] },
];

const ids = (themes: ThemeId[]) => fitting(list, themes).map((s) => s.id);

describe('cenário automático', () => {
  it('escolhe o cenário com mais temas marcados', () => {
    expect(ids(['geografia'])).toEqual(['a']);
    expect(ids(['geografia', 'dev', 'qa'])).toEqual(['b']);
    expect(ids(['geografia', 'cozinha', 'mistura'])).toEqual(['a']);
  });

  it('sorteia entre os empatados, e entre todos com a Mistura ou com tema sem cenário', () => {
    expect(ids(['geografia', 'dev'])).toEqual(['a', 'b']);
    expect(ids(['mistura'])).toEqual(['padrao', 'a', 'b']);
    expect(ids(['cozinha'])).toEqual(['padrao', 'a', 'b']);
    expect(new Set(SCENERIES.map((_, draw) => sceneryOf('auto', ['mistura'], draw))).size).toBe(
      SCENERIES.length,
    );
  });

  it('a escolha da mesa vale mais que os temas', () => {
    expect(sceneryOf('madeira', ['geografia'], 3)).toBe('madeira');
  });
});

describe('escolha da mesa', () => {
  it('começa no automático, só muda pelo anfitrião e recusa cenário que não existe', () => {
    const sent: ServerMsg[] = [];
    const room = new Room('MESA', {
      send: (_, msg) => sent.push(structuredClone(msg)),
      deal: async () => ({ main: [], filler: [] }),
    });
    room.add('ana', 'Ana');
    room.add('bia', 'Bia');
    const options = { t: 'options', themes: ['dev'], pages: ['inteira'], level: 2 } as const;
    const ask = (who: string, scenery?: unknown) =>
      room.handle(who, {
        ...options,
        themes: [...options.themes],
        pages: [...options.pages],
        scenery: scenery as never,
      });

    expect(room.view().scenery).toBe('auto');
    ask('bia', 'madeira');
    expect(room.view().scenery).toBe('auto');
    ask('ana', 'madeira');
    expect(room.view().scenery).toBe('madeira');
    expect(sent.at(-1)).toMatchObject({ t: 'options', scenery: 'madeira' });
    for (const bad of ['toString', 7, {}, undefined]) ask('ana', bad);
    expect(room.view().scenery).toBe('madeira');
  });
});
