import { plain, THEMES } from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';
import { readWords } from '../src/words/files.ts';

const bank = readWords();

describe('banco de palavras', () => {
  const themes = Object.entries(bank);

  it('tem entradas bem formadas e sem repetição dentro do tema', () => {
    for (const [theme, list] of themes) {
      expect(new Set(list.map((e) => e.grid)).size, theme).toBe(list.length);
      for (const e of list) {
        expect(e.grid, `${theme}: ${e.answer}`).toMatch(/^[A-Z]{2,13}$/);
        expect(e.clue.length, e.answer).toBeGreaterThan(8);
        expect(e.clue.length, e.answer).toBeLessThan(90);
      }
    }
  });

  it('tem um arquivo para cada tema do jogo', () => {
    for (const t of THEMES) if (t.id !== 'mistura') expect(bank[t.id]?.length, t.id).toBeGreaterThan(30);
  });

  it('não entrega a resposta na dica', () => {
    for (const [, list] of themes)
      for (const e of list) {
        const words = e.clue.split(/[^\p{L}]+/u).map(plain);
        expect(words, `${e.answer}: ${e.clue}`).not.toContain(e.grid);
      }
  });
});
