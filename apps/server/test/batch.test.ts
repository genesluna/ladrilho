import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plain } from '@ladrilho/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { advance, crossed, exam, reread, sheet, sift, solved, voted } from '../src/words/batch.ts';
import { echo } from '../src/words/echo.ts';
import type { Source } from '../src/words/files.ts';
import { echoes } from '../src/words/fresh.ts';

const e = (answer: string, clue: string, more: Partial<Source> = {}): Source => ({
  answer,
  clue,
  grid: plain(answer),
  theme: 'dev',
  level: 1,
  line: 1,
  ...more,
});
const why = (list: Source[], bank: Record<string, Source[]> = {}) =>
  sift(list, 'dev', bank).out.map((o) => o.why);

describe('dica parecida', () => {
  it('reconhece a mesma ideia pelas palavras cheias, ainda que flexionadas', () => {
    expect(
      echo('Surfistas esperam por ela', ['Vai e vem', 'O surfista espera a perfeita'], 2),
    ).toBe('O surfista espera a perfeita');
    expect(echo('Surfistas esperam por ela', ['O surfista espera a perfeita'], 3)).toBeUndefined();
  });

  it('não conta palavra de ligação nem o aviso de língua', () => {
    expect(
      echo('Casa em inglês, para quem volta', ['Botão em inglês, para quem sai'], 1),
    ).toBeUndefined();
  });

  it('acusa a dica igual mesmo sem palavra cheia', () => {
    expect(echo('Vai e vem', ['vai e vem!'], 1)).toBe('vai e vem!');
  });
});

describe('filtro das regras', () => {
  it('compara com o banco inteiro, e não só com o tema', () => {
    const bank = {
      dev: [e('Bit', 'Zero ou um')],
      curtas: [e('Onda', 'O surfista espera por ela', { theme: 'curtas' })],
    };
    expect(why([e('Onda', 'Leva o rádio e o surfista')], bank)).toEqual([
      expect.stringContaining('surfista espera'),
    ]);
    expect(why([e('Onda', 'Leva o Wi-Fi pelo ar')], bank)).toEqual([]);
  });

  it('compara as candidatas entre si e fica com a primeira', () => {
    const [first, second] = [
      e('Fio', 'O mouse perdeu o dele'),
      e('Fio', 'Rabo que o mouse perdeu', { line: 2 }),
    ];
    expect(sift([first, second], 'dev', {})).toMatchObject({
      kept: [first],
      out: [{ entry: second }],
    });
  });

  it('uma candidata reprovada não derruba a seguinte', () => {
    expect(
      why([e('Fio', 'O mouse perdeu o dele.'), e('Fio', 'Rabo que o mouse perdeu', { line: 2 })]),
    ).toEqual(['dica não termina com ponto']);
  });

  it('nem quando a resposta é longa ou a dica é a mesma', () => {
    const [bad, good] = [
      e('Monitor', 'Mostra tudo na mesa.'),
      e('Monitor', 'Segunda tela de quem programa', { line: 2 }),
    ];
    expect(sift([bad, good], 'dev', {})).toMatchObject({ kept: [good], out: [{ entry: bad }] });
    const [pipe, cano] = [
      e('Pipe', 'Leva de um lado a outro.'),
      e('Cano', 'Leva de um lado a outro', { line: 2 }),
    ];
    expect(sift([pipe, cano], 'dev', {})).toMatchObject({ kept: [cano], out: [{ entry: pipe }] });
  });

  it('entre candidatas boas, a resposta longa e a dica valem para a primeira', () => {
    expect(
      why([
        e('Monitor', 'Mostra tudo na mesa'),
        e('Monitor', 'Segunda tela de quem programa', { line: 2 }),
      ]),
    ).toEqual([expect.stringContaining('repetida')]);
    expect(
      why([
        e('Pipe', 'Leva de um lado a outro'),
        e('Cano', 'Leva de um lado a outro', { line: 2 }),
      ]),
    ).toEqual([expect.stringContaining('mesma dica')]);
  });

  it('reprova também o que o conferidor só avisa', () => {
    expect(why([e('Coxa', 'Vem com a sobrecoxa')])).toEqual([expect.stringContaining('SOBRECOXA')]);
  });

  it('reprova a dica que já é de outra resposta do mesmo tamanho', () => {
    expect(
      why([e('Liso', 'Sem um tostão')], {
        brasil: [e('Duro', 'Sem um tostão', { theme: 'brasil' })],
      }),
    ).toHaveLength(1);
  });
});

describe('prova às cegas', () => {
  it('não mostra a resposta, e só dá letras fora do nível leve', () => {
    expect(crossed(e('Cache', 'x', { level: 2 }))).toBe('_A_H_');
    expect(crossed(e('Cache', 'x'))).toBe('_____');
    expect(exam([e('Cache', 'Guarda para não buscar de novo', { line: 7 })])).toBe(
      '7|Guarda para não buscar de novo|5|_____',
    );
  });

  it('só passa quem chega à resposta, e só a ela', () => {
    const list = ['Email', 'Rede', 'Cabo', 'Site', 'Voz'].map((answer, k) =>
      e(answer, 'x', { line: k + 1 }),
    );
    const { kept, out } = solved(list, '1|EMAIL\n2|rede, Cabo\n3|Fios\n4|\n');
    expect(kept.map((k) => k.answer)).toEqual(['Email']);
    expect(out.map((o) => o.why)).toEqual([
      'às cegas, "Cabo" também cabe',
      'às cegas, deu "Fios"',
      'às cegas, sem resposta',
      'às cegas, sem resposta',
    ]);
  });

  it('aceita a grafia com ou sem acento', () => {
    expect(solved([e('Vídeo', 'x')], '1|video, Vídeo').kept).toHaveLength(1);
  });

  it('só conta a alternativa que cabe na grade', () => {
    expect(solved([e('Email', 'x')], '1|email, correio eletrônico').kept).toHaveLength(1);
    // Cache médio mostra _A_H_: "Tacho" respeita as letras, e "Pilha" não.
    const cache = e('Cache', 'x', { level: 2 });
    expect(solved([cache], '1|cache, pilha').kept).toHaveLength(1);
    expect(solved([cache], '1|cache, tacho').out.map((o) => o.why)).toEqual([
      'às cegas, "tacho" também cabe',
    ]);
  });
});

describe('critérios', () => {
  it('só passa quem tem sim nas cinco', () => {
    const list = [1, 2, 3, 4].map((line) => e('Bit', 'x', { line }));
    const { kept, out } = voted(
      list,
      '1|sim, Sim, sim, sim, sim\n2|sim, não, sim, dúvida, sim\n3|sim, sim, sim, sim\n',
    );
    expect(kept.map((k) => k.line)).toEqual([1]);
    expect(out.map((o) => o.why)).toEqual([
      'critério: resposta única, interesse',
      'sem os cinco votos',
      'sem os cinco votos',
    ]);
  });

  it('mostra ao leitor as dicas que a resposta já tem, sem repetir', () => {
    const old = [
      e('Onda', 'Vai e vem', { theme: 'a' }),
      e('Onda', 'Vai e vem', { theme: 'b' }),
      e('Mar', 'Azul'),
    ];
    expect(sheet([e('Onda', 'Leva o Wi-Fi')], { a: old })).toBe(
      '1|Onda|Leva o Wi-Fi|1\n    já tem: Vai e vem',
    );
  });
});

describe('releitura', () => {
  const list = [e('Fio', 'x', { line: 3 }), e('Voz', 'x', { line: 8 })];

  it('tira o que foi cortado, com o motivo', () => {
    expect(reread(list, '8|definição\n')).toMatchObject({
      kept: [list[0]],
      out: [{ entry: list[1], why: 'definição' }],
    });
    expect(reread(list, '').kept).toEqual(list);
  });

  it('recusa corte sem motivo ou de número que não está na lista', () => {
    expect(() => reread(list, '8')).toThrow('8');
    expect(() => reread(list, '5|definição')).toThrow('5');
  });
});

describe('lote na pasta', () => {
  let dir: string;
  const put = (name: string, text: string) => writeFileSync(join(dir, name), text);
  const get = (name: string) => readFileSync(join(dir, name), 'utf8');
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lote-'));
    put(
      'candidatas.txt',
      'Email|Carta que chega em segundos|1\nCabo|Liga as coisas|1\nVoz|A Alexa obedece a ela|1\nFio|Acaba com ponto.|1\n',
    );
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it('avança um filtro de cada vez e termina com as aprovadas e o resumo', () => {
    expect(advance('dev', dir, {})).toContain('regras: 3 de 4');
    put('respostas.txt', '1|email\n2|fios\n3|voz\n');
    expect(advance('dev', dir, {})).toContain('às cegas: 2 de 3');
    expect(get('leitura.txt')).not.toContain('Cabo');
    put('votos.txt', '1|sim, sim, sim, sim, sim\n3|sim, sim, sim, não, sim\n');
    expect(advance('dev', dir, {})).toContain('critérios: 1 de 2');
    expect(get('finalistas.txt')).toBe('1|Email|Carta que chega em segundos|1');
    put('cortes.txt', '');
    expect(advance('dev', dir, {})).toContain('ficaram 1 de 1');
    expect(get('aprovadas.txt')).toBe('Email|Carta que chega em segundos|1\n');
    expect(get('resumo.md')).toContain('4 candidatas, 1 aprovadas.');
  });

  it('recusa respostas dadas a outra versão do lote', () => {
    advance('dev', dir, {});
    put('candidatas.txt', 'Email|Substitui a reunião|1\n');
    expect(() => advance('dev', dir, {})).toThrow('outra versão');
  });
});

describe('dicas novas no PR', () => {
  const old = [e('Onda', 'O surfista espera por ela'), e('Onda', 'O surfista espera a perfeita')];

  it('não cobra o que já estava no banco, nem se mudou de tema ou de nível', () => {
    expect(echoes(old, [old[0], { ...old[1], theme: 'natureza', level: 2 }])).toEqual([]);
  });

  it('acusa a nova que repete a ideia de outra', () => {
    const fresh = e('Onda', 'Espera de todo surfista', { theme: 'qa' });
    expect(echoes(old, [...old, fresh])).toEqual([
      { entries: [fresh], what: 'parecida com "O surfista espera por ela"' },
    ]);
  });

  it('deixa reescrever uma dica: a antiga já não está no banco', () => {
    expect(echoes([old[0]], [e('Onda', 'O surfista espera, o rádio usa')])).toEqual([]);
  });

  it('deixa retocar uma dica antiga que já era parecida com outra', () => {
    const fixed = e('Onda', 'O surfista espera pela perfeita');
    expect(echoes(old, [old[0], fixed])).toEqual([]);
    // Um retoque só perdoa uma dica: a outra é nova mesmo.
    expect(echoes(old, [old[0], fixed, e('Onda', 'Surfista espera sentado')])).toHaveLength(1);
  });

  it('deixa retocar num tema a dica que está igual em outro', () => {
    const twin = { ...old[0], theme: 'natureza' };
    expect(
      echoes([old[0], twin], [old[0], { ...twin, clue: 'O surfista espera sempre por ela' }]),
    ).toEqual([]);
  });

  it('acusa a cópia de uma dica que já está em outro tema', () => {
    const copy = { ...old[0], theme: 'natureza' };
    expect(echoes([old[0]], [copy, old[0]])).toEqual([
      { entries: [copy], what: 'já está em dev.txt' },
    ]);
    // Retocar até ficar igual a outra também é copiar.
    expect(echoes(old, [old[0], copy])).toHaveLength(1);
  });
});
