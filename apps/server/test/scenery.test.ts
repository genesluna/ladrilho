import { popular, sceneryOf, type Scenery, type ServerMsg } from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';
import { Room } from '../src/game/room.ts';

const list: Scenery[] = [
  { id: 'padrao', name: 'Padrão', themes: [] },
  { id: 'a', name: 'A', themes: ['geografia', 'natureza'] },
  { id: 'b', name: 'B', themes: ['dev', 'qa'] },
];

describe('cenário automático', () => {
  it('escolhe o cenário com mais temas marcados', () => {
    expect(popular(list, ['geografia'])).toBe('a');
    expect(popular(list, ['geografia', 'dev', 'qa'])).toBe('b');
  });

  it('fica no padrão com a Mistura, com tema sem cenário e no empate', () => {
    expect(popular(list, ['mistura'])).toBe('padrao');
    expect(popular(list, ['cozinha'])).toBe('padrao');
    expect(popular(list, ['geografia', 'dev'])).toBe('padrao');
  });

  it('a escolha da mesa vale mais que os temas', () => {
    expect(sceneryOf('madeira', ['geografia'])).toBe('madeira');
  });
});

describe('escolha da mesa', () => {
  it('começa no automático, só muda pelo anfitrião e recusa cenário que não existe', () => {
    const sent: ServerMsg[] = [];
    const room = new Room('MESA', { send: (_, msg) => sent.push(structuredClone(msg)), deal: async () => ({ main: [], filler: [] }) });
    room.add('ana', 'Ana');
    room.add('bia', 'Bia');
    const options = { t: 'options', themes: ['dev'], pages: ['inteira'], level: 2 } as const;
    const ask = (who: string, scenery?: unknown) => room.handle(who, { ...options, themes: [...options.themes], pages: [...options.pages], scenery: scenery as never });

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
