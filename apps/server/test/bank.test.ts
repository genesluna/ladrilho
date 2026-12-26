import { THEMES } from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';
import { problems } from '../src/words/check.ts';
import { readWords } from '../src/words/files.ts';

const bank = readWords();

describe('banco de palavras', () => {
  for (const [theme, list] of Object.entries(bank)) it(`${theme}: sem repetição, dica fora de medida ou resposta entregue`, () => expect(problems(list)).toEqual([]));

  it('tem um arquivo farto para cada tema do jogo', () => {
    for (const t of THEMES) if (t.id !== 'mistura') expect(bank[t.id]?.length, t.id).toBeGreaterThan(500);
  });

  it('acusa o que deve acusar', () => {
    const e = (answer: string, clue: string) => ({ answer, clue, grid: answer.toUpperCase(), theme: 'x', level: 2 as const });
    expect(problems([e('Rio', 'O rio que passa')])).toHaveLength(1);
    expect(problems([e('Correr', 'O que o corredor faz')])).toHaveLength(1);
    expect(problems([e('Pintura', 'Obra de quem pintou')])).toHaveLength(0);
    expect(problems([e('Pintura', 'Arte de Tarsila'), e('Pintura', 'Tela pronta')])).toHaveLength(1);
    expect(problems([e('Gato', 'Bichano'), e('Gato', 'Mia no telhado')])).toHaveLength(0);
    expect(problems([e('Gato', 'Mia no telhado'), e('Gato', 'Mia no telhado')])).toHaveLength(1);
    expect(problems([e('Lua', 'x'.repeat(60))])).toHaveLength(1);
    expect(problems([e('Fada', 'A do dente paga por unidade')])).toHaveLength(1);
    expect(problems([e('Fada', 'A (?) do dente paga por unidade')])).toHaveLength(0);
  });
});
