import { readFileSync } from 'node:fs';
import { THEMES, plain } from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';
import { clashes, doubts, problems, report } from '../src/words/check.ts';
import { parse, readWords, type Source } from '../src/words/files.ts';

const bank = readWords();
const e = (answer: string, clue: string, more: Partial<Source> = {}): Source => ({
  answer,
  clue,
  grid: plain(answer),
  theme: 'x',
  level: 2,
  line: 1,
  ...more,
});

describe('banco de palavras', () => {
  for (const [theme, list] of Object.entries(bank))
    it(`${theme}: sem repetição, dica fora de medida ou resposta entregue`, () =>
      expect(problems(list)).toEqual([]));

  it('não dá a mesma dica a duas respostas do mesmo tamanho, nem em temas diferentes', () =>
    expect(clashes(Object.values(bank).flat())).toEqual([]));

  it('tem um arquivo farto para cada tema do jogo', () => {
    for (const t of THEMES)
      if (t.id !== 'mistura') expect(bank[t.id]?.length, t.id).toBeGreaterThan(500);
  });

  it('acusa o que deve acusar', () => {
    expect(problems([e('Rio', 'O rio que passa')])).toHaveLength(1);
    expect(problems([e('Correr', 'O que o corredor faz')])).toHaveLength(1);
    expect(problems([e('Pintura', 'Obra de quem pintou')])).toHaveLength(0);
    expect(problems([e('Pintura', 'Arte de Tarsila'), e('Pintura', 'Tela pronta')])).toHaveLength(
      1,
    );
    expect(problems([e('Gato', 'Bichano'), e('Gato', 'Mia no telhado')])).toHaveLength(0);
    expect(problems([e('Gato', 'Mia no telhado'), e('Gato', 'Mia no telhado')])).toHaveLength(1);
    expect(problems([e('Lua', 'x'.repeat(60))])).toHaveLength(1);
    expect(problems([e('Fada', 'A do dente paga por unidade')])).toHaveLength(1);
    expect(problems([e('Fada', 'A (?) do dente paga por unidade')])).toHaveLength(0);
  });

  it('acusa a mesma dica para respostas do mesmo tamanho', () => {
    const duro = e('Duro', 'Sem um tostão no bolso', { theme: 'brasil', line: 7 });
    const liso = e('Liso', 'sem um tostão, no bolso', { theme: 'curtas', line: 9 });
    expect(clashes([duro, liso])).toEqual([{ entries: [duro, liso], what: expect.any(String) }]);
    expect(clashes([e('Bios', 'Vida, em grego'), e('Zoe', 'Vida, em grego')])).toEqual([]);
    expect(
      clashes([
        e('Manga', 'Fruta da camisa', { theme: 'a' }),
        e('Manga', 'Fruta da camisa', { theme: 'b' }),
      ]),
    ).toEqual([]);
    expect(clashes([e('Açaí', 'Roxo na tigela'), e('Acai', 'Roxo na tigela')])).toEqual([]);
  });

  it('não confunde dicas que só um número, um acento, um símbolo ou a lacuna separa', () => {
    expect(clashes([e('Ac', 'Elemento 89 da tabela'), e('Ni', 'Elemento 28 da tabela')])).toEqual(
      [],
    );
    expect(clashes([e('Ana', 'Casa da avó'), e('Rui', 'Casa da avô')])).toEqual([]);
    expect(clashes([e('Qt', 'Feito em C++'), e('Vs', 'Feito em C#')])).toEqual([]);
    expect(clashes([e('Mata', 'Quem (?) cobra'), e('Pica', 'Quem cobra (?)')])).toEqual([]);
  });

  it('avisa quando o mesmo par tem níveis diferentes, sem reprovar', () => {
    const pair = [
      e('Donga', 'Registrou "Pelo Telefone"', { theme: 'brasil' }),
      e('Donga', 'Registrou Pelo Telefone', { theme: 'musica', level: 3 }),
    ];
    expect(doubts(pair)).toEqual([{ entries: pair, what: 'mesmo par com níveis diferentes' }]);
    expect(doubts([pair[0], { ...pair[1], level: 2 }])).toEqual([]);
    expect(doubts([pair[0], { ...pair[1], clue: 'Pioneiro do samba gravado' }])).toEqual([]);
    expect(report({ brasil: [pair[0]], musica: [pair[1]] })).toMatchObject({ errors: 0 });
  });

  it('avisa quando a resposta está dentro de uma palavra da dica', () => {
    expect(doubts([e('Coxa', 'Vem com a sobrecoxa')])).toHaveLength(1);
    expect(doubts([e('Título', 'Costuma ganhar subtítulo')])).toHaveLength(1);
    expect(doubts([e('Coxa', 'Vem com a sobrecoxa, a outra sobrecoxa')])).toHaveLength(1);
    // Curta demais, ou só juntando palavras vizinhas ou as duas metades do hífen.
    expect(
      doubts([
        e('Par', 'Soma de dois ímpares'),
        e('Caro', 'Fica rouco'),
        e('Rosa', 'Mar o salgou'),
        e('Arca', 'Beira-mar cabe nela'),
      ]),
    ).toEqual([]);
  });

  it('não avisa do que já é erro', () => {
    for (const word of [e('Coxa', 'Vem com a sobre-coxa'), e('Pintura', 'O que as pinturas são')]) {
      expect(problems([word])).toHaveLength(1);
      expect(doubts([word])).toEqual([]);
    }
  });

  it('ao conferir um tema, mostra o conflito dele com outro arquivo e cala os alheios', () => {
    const small = {
      dev: [e('Pipe', 'Leva de um lado a outro', { theme: 'dev', line: 3 })],
      cozinha: [e('Cano', 'Leva de um lado a outro', { theme: 'cozinha', line: 5 })],
      qa: [e('Log', 'Diário do servidor', { theme: 'qa' })],
    };
    const { lines, errors } = report(small, ['dev']);
    expect(errors).toBe(1);
    expect(lines.join('\n')).toContain('dev.txt:3  Pipe');
    expect(lines.join('\n')).toContain('cozinha.txt:5  Cano');
    expect(report(small, ['qa']).errors).toBe(0);
    expect(report(small).errors).toBe(1);
  });

  it('lê a linha com ou sem nível e recusa a que não tem a forma certa', () => {
    expect(parse('Açaí|Roxo na tigela|1')).toEqual({
      answer: 'Açaí',
      grid: 'ACAI',
      clue: 'Roxo na tigela',
      level: 1,
    });
    expect(parse('Açaí|Roxo na tigela')?.level).toBe(2);
    for (const bad of [
      'Açaí',
      'Açaí|',
      '|Roxo na tigela',
      'Açaí|Roxo na tigela|4',
      'Açaí|Roxo na tigela|',
      'Açaí|Roxo|na tigela|1',
    ])
      expect(parse(bad), bad).toBeNull();
  });

  it('aponta a linha certa do arquivo', () => {
    const [first] = bank.dev;
    const text = readFileSync(new URL('../words/dev.txt', import.meta.url), 'utf8').split(/\r?\n/);
    expect(text[first.line - 1]).toBe(`${first.answer}|${first.clue}|${first.level}`);
    expect(text[bank.dev.at(-1)!.line - 1]).toContain(bank.dev.at(-1)!.clue);
  });
});
