import { fitting, SCENERIES, sceneryOf, type Scenery, type ThemeId } from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';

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
