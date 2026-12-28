import { beforeEach, describe, expect, it, vi } from 'vitest';
import { send } from '../src/game/net.ts';
import {
  arrow,
  askCheck,
  askHelp,
  cycle,
  erase,
  openGrid,
  openWord,
  peek,
  rate,
  reveal,
  select,
  turn,
  type,
} from '../src/game/play.ts';
import { activeWord, apply, get, set } from '../src/game/store.ts';
import {
  AMOR,
  bad,
  CACA,
  cell,
  GATO,
  heard,
  reset,
  room,
  TEMPO,
  TIO,
  TREM,
  welcome,
  WORDS,
  wordText,
} from './round.ts';

vi.mock('../src/game/net.ts', () => ({ send: vi.fn() }));

const sent = (t: string) =>
  vi
    .mocked(send)
    .mock.calls.map(([m]) => m)
    .filter((m) => m.t === t);
const write = (text: string) => [...text].forEach(type);
const at = () => [get().sel!.cell, get().sel!.dir];

function enter(view = room()) {
  welcome(view);
  vi.mocked(send).mockClear();
}

beforeEach(() => {
  reset();
  enter();
});

describe('digitar', () => {
  it('escreve com o lápis de quem digita, avisa a mesa e avança', () => {
    select(5, 'A');
    type('T');
    expect(cell(5)).toMatchObject({ ch: 'T', pen: 3 });
    expect(sent('set')).toEqual([{ t: 'set', cell: 5, ch: 'T' }]);
    expect(at()).toEqual([6, 'A']);
    select(31, 'D');
    write('CA');
    expect(at()).toEqual([39, 'D']);
  });

  it('repetir a letra que já está lá só avança', () => {
    enter(room({ written: { [TEMPO]: 'TEMPO' } }));
    select(5, 'A');
    type('T');
    expect(sent('set')).toEqual([]);
    expect(cell(5).pen).toBe(6);
    expect(at()).toEqual([6, 'A']);
  });

  it('pula as casas travadas', () => {
    enter(room({ hinted: { 6: 'E', 7: 'M' } }));
    select(5, 'A');
    type('T');
    expect(at()).toEqual([8, 'A']);
  });

  it('engole as letras puladas de quem digita a palavra inteira', () => {
    enter(room({ hinted: { 6: 'E', 7: 'M' } }));
    select(5, 'A');
    write('TEMPO');
    expect(wordText(TEMPO)).toBe('TEMPO');
    expect(sent('set').map((m) => 'ch' in m && m.ch)).toEqual(['T', 'P', 'O']);
    expect(heard('nudge').map((e) => e.cell)).toEqual([6, 7]);
  });

  it('não engole nada de quem segue direto para a próxima letra', () => {
    enter(room({ hinted: { 6: 'E', 7: 'M' } }));
    select(5, 'A');
    write('TPO');
    expect(wordText(TEMPO)).toBe('TEMPO');
  });

  // play.ts, type(): `skipped` só é guardado quando sobra casa depois das puladas; no fim da palavra a letra cai em outra casa.
  it('engole a letra pulada também quando ela é a última da palavra', () => {
    enter(room({ hinted: { 9: 'O' } }));
    select(5, 'A');
    write('TEMPO');
    expect(wordText(TEMPO)).toBe('TEMPO');
  });

  it('casa travada não muda, mas o cursor segue', () => {
    enter(room({ hinted: { 5: 'T' } }));
    select(5, 'A');
    type('X');
    expect(cell(5).ch).toBe('T');
    expect(sent('set')).toEqual([]);
    expect(heard('nudge')).toEqual([{ t: 'nudge', cell: 5 }]);
    expect(at()).toEqual([6, 'A']);
  });

  it('no fim da palavra volta para a lacuna, e sem lacuna fica onde está', () => {
    select(7, 'A');
    write('MPO');
    expect(at()).toEqual([5, 'A']);
    write('TE');
    select(9, 'A');
    type('A');
    expect(wordText(TEMPO)).toBe('TEMPA');
    expect(at()).toEqual([9, 'A']);
  });
});

describe('apagar', () => {
  beforeEach(() => enter(room({ written: { [TEMPO]: 'TEMPO' }, hinted: { 7: 'M' } })));

  it('apaga a casa do cursor sem sair dela', () => {
    select(6, 'A');
    erase();
    expect(cell(6)).toMatchObject({ ch: '', pen: null });
    expect(at()).toEqual([6, 'A']);
    expect(sent('set')).toEqual([{ t: 'set', cell: 6, ch: '' }]);
  });

  it('em casa vazia apaga a anterior, pulando as travadas', () => {
    select(8, 'A');
    erase();
    erase();
    expect(wordText(TEMPO)).toBe('T_M_O');
    expect(at()).toEqual([6, 'A']);
  });

  it('no começo da palavra não há o que apagar antes', () => {
    select(5, 'A');
    erase();
    erase();
    expect(sent('set')).toHaveLength(1);
    expect(at()).toEqual([5, 'A']);
  });

  it('casa travada não se apaga', () => {
    select(7, 'A');
    erase();
    expect(wordText(TEMPO)).toBe('T_MPO');
  });
});

describe('setas', () => {
  it('primeiro viram a direção, depois andam', () => {
    select(7, 'A');
    arrow(0, 1);
    expect(at()).toEqual([7, 'D']);
    arrow(0, 1);
    expect(at()).toEqual([12, 'D']);
    arrow(0, -1);
    expect(at()).toEqual([7, 'D']);
    arrow(-1, 0);
    arrow(-1, 0);
    expect(at()).toEqual([6, 'A']);
  });

  it('pulam as casas de dica e ficam com a direção que existe na chegada', () => {
    select(6, 'A');
    arrow(0, 1); // 11 é a dica de TIO
    expect(at()).toEqual([16, 'D']);
    select(8, 'A');
    arrow(0, 1); // 13 não tem letra; em 18 só passa a horizontal
    expect(at()).toEqual([18, 'A']);
  });

  it.each([
    ['base da primeira grade', 26, 'D', 0, 1],
    ['fim de uma linha', 9, 'A', 1, 0],
    ['fim da linha que encosta em outra', 19, 'A', 1, 0],
    ['topo da segunda grade', 31, 'D', 0, -1],
    ['começo de linha da segunda grade', 34, 'A', -1, 0],
    ['base da segunda grade', 43, 'D', 0, 1],
  ] as const)('não saem da grade: %s', (_, start, dir, dx, dy) => {
    select(start, dir);
    arrow(dx, dy);
    expect(at()).toEqual([start, dir]);
  });

  it('nunca passam de uma grade para outra, seja qual for a casa', () => {
    for (const i of Object.keys(get().game!.cells).map(Number))
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        select(i, dx ? 'A' : 'D');
        for (let k = 0; k < 8; k++) arrow(dx, dy);
        expect(get().sel!.cell < 30).toBe(i < 30);
      }
  });
});

describe('escolher a palavra', () => {
  it('clicar de novo na mesma casa vira a direção, se houver outra palavra', () => {
    select(7, 'A');
    select(7);
    expect(at()).toEqual([7, 'D']);
    turn();
    expect(at()).toEqual([7, 'A']);
    select(9);
    select(9);
    expect(at()).toEqual([9, 'A']);
  });

  it('clicar fora das letras não faz nada, e cada mudança avisa a mesa uma vez', () => {
    select(9, 'A');
    select(9, 'A');
    select(0);
    expect(at()).toEqual([9, 'A']);
    expect(sent('cursor')).toEqual([{ t: 'cursor', cell: 9, dir: 'A' }]);
  });

  it('abrir uma palavra leva à primeira casa vazia ou, cheia, à primeira que ainda muda', () => {
    enter(room({ written: { [TEMPO]: 'TE', [GATO]: 'GATO' }, hinted: { 34: 'G' } }));
    openWord(WORDS[TEMPO]);
    expect(at()).toEqual([7, 'A']);
    openWord(WORDS[GATO]);
    expect(at()).toEqual([35, 'A']);
  });

  const walk = (step: 1 | -1, times: number) =>
    Array.from({ length: times }, () => (cycle(step), activeWord(get())!.id));

  it('Tab percorre grade a grade, horizontais antes das verticais, e dá a volta', () => {
    openWord(WORDS[TEMPO]);
    expect(walk(1, 6)).toEqual([TREM, AMOR, TIO, GATO, CACA, TEMPO]);
    expect(walk(-1, 6)).toEqual([CACA, GATO, TIO, AMOR, TREM, TEMPO]);
  });

  it('Tab pula as resolvidas nos dois sentidos', () => {
    enter(room({ solved: { [TREM]: 'TREM', [GATO]: 'GATO' } }));
    openWord(WORDS[TEMPO]);
    expect(walk(1, 4)).toEqual([AMOR, TIO, CACA, TEMPO]);
    expect(walk(-1, 4)).toEqual([CACA, TIO, AMOR, TEMPO]);
  });

  it('mudar de grade abre a primeira palavra em aberto dela', () => {
    openGrid(1);
    expect(activeWord(get())!.id).toBe(GATO);
    enter(room({ solved: { [GATO]: 'GATO' } }));
    openGrid(1);
    expect(activeWord(get())!.id).toBe(CACA);
    openGrid(0);
    expect(activeWord(get())!.id).toBe(TEMPO);
    openGrid(7);
    expect(activeWord(get())!.id).toBe(TEMPO);
  });
});

describe('pedidos à mesa', () => {
  it('a dica vai para a casa do cursor ou, se travada, para a primeira livre da palavra', () => {
    enter(room({ hinted: { 5: 'T' } }));
    vi.useFakeTimers();
    const twice = () => (reveal(), vi.advanceTimersByTime(500), reveal());
    select(8, 'A');
    twice();
    select(5, 'A');
    twice();
    vi.useRealTimers();
    expect(sent('hint')).toEqual([
      { t: 'hint', cell: 8 },
      { t: 'hint', cell: 6 },
    ]);
  });

  it('revelar e ver a resposta só valem no segundo toque, no mesmo lugar e a tempo', () => {
    vi.useFakeTimers();
    select(8, 'A');
    reveal();
    // Toque duplo sem querer, outra casa e demora não confirmam.
    vi.advanceTimersByTime(100);
    reveal();
    vi.advanceTimersByTime(500);
    select(7, 'A');
    reveal();
    vi.advanceTimersByTime(5000);
    reveal();
    expect(sent('hint')).toEqual([]);
    peek(TEMPO);
    vi.advanceTimersByTime(500);
    peek(TEMPO);
    vi.useRealTimers();
    expect(sent('open')).toEqual([{ t: 'open', word: TEMPO }]);
  });

  it('o voto na dica vai para o servidor, e o último é o que fica', () => {
    rate(TEMPO, 'ruim');
    rate(TEMPO, 'confusa');
    expect(sent('rate')).toEqual([
      { t: 'rate', word: TEMPO, rating: 'ruim' },
      { t: 'rate', word: TEMPO, rating: 'confusa' },
    ]);
    expect(get().ratings).toEqual({ [TEMPO]: 'confusa' });
  });

  it('tocar de novo em "Dica ruim" não apaga o motivo já dado', () => {
    rate(TEMPO, 'confusa');
    rate(TEMPO, 'ruim');
    expect(sent('rate')).toEqual([{ t: 'rate', word: TEMPO, rating: 'confusa' }]);
    expect(get().ratings).toEqual({ [TEMPO]: 'confusa' });
    // Quem mudou de ideia pode mudar de novo.
    rate(TEMPO, 'boa');
    rate(TEMPO, 'ruim');
    expect(get().ratings).toEqual({ [TEMPO]: 'ruim' });
  });

  it('sem dicas sobrando não pede', () => {
    set({ game: { ...get().game!, hints: 0 } });
    reveal();
    expect(sent('hint')).toEqual([]);
  });

  it('pede ajuda com a palavra do cursor, a não ser que já esteja resolvida', () => {
    enter(room({ solved: { [GATO]: 'GATO' } }));
    select(12, 'D');
    askHelp();
    select(34, 'A');
    askHelp();
    expect(sent('help')).toEqual([{ t: 'help', word: AMOR }]);
  });

  it('propõe a conferência', () => {
    askCheck();
    expect(sent('check')).toEqual([{ t: 'check' }]);
  });
});

describe('durante a revelação', () => {
  it('nada é escrito, apagado nem pedido', () => {
    vi.useFakeTimers();
    try {
      enter(room({ written: { [TEMPO]: 'TEMPA' } }));
      select(9, 'A');
      vi.mocked(send).mockClear();
      apply({ t: 'verdict', items: [bad(TEMPO, 'TEMPA')] });
      type('O');
      erase();
      reveal();
      askCheck();
      select(34, 'A');
      cycle(1);
      expect(wordText(TEMPO)).toBe('TEMPA');
      expect(at()).toEqual([9, 'A']);
      expect(send).not.toHaveBeenCalled();
      vi.runAllTimers();
      type('O');
      expect(wordText(TEMPO)).toBe('TEMPO');
    } finally {
      vi.useRealTimers();
    }
  });

  it('fora da partida também não se escreve', () => {
    apply({ t: 'finished', elapsed: 1 });
    type('T');
    expect(send).not.toHaveBeenCalled();
  });
});
