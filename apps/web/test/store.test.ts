import type { ServerMsg, Verdict } from '@ladrilho/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { erase, select, type } from '../src/game/play.ts';
import { activeGrid, apply, get, hasGuess, player, troubled, useStore } from '../src/game/store.ts';
import {
  AMOR,
  ANA,
  bad,
  BIA,
  CACA,
  cell,
  cellsOfWord,
  fx,
  GATO,
  heard,
  person,
  reset,
  right,
  room,
  talk,
  TEMPO,
  TIO,
  TREM,
  welcome,
  wordText,
  WORDS,
} from './round.ts';

vi.mock('../src/game/net.ts', () => ({ send: vi.fn() }));

beforeEach(reset);

describe('entrar na mesa', () => {
  it('monta a rodada e põe o cursor na primeira palavra em aberto', () => {
    welcome(room({ solved: { [TEMPO]: 'TEMPO' }, wrong: [GATO] }));
    expect(get()).toMatchObject({
      conn: 'open',
      me: 'ana',
      code: 'MESA',
      host: 'ana',
      phase: 'playing',
      themes: ['dev'],
      pages: ['inteira', 'dividida'],
      sel: { cell: 2, dir: 'D' },
    });
    expect(get().players.map((p) => p.id)).toEqual(['ana', 'bia']);
    expect(get().game).toMatchObject({ hints: 3, wrong: [GATO], took: null });
    expect(cell(7)).toMatchObject({ ch: 'M', locked: true, words: [TEMPO, AMOR] });
    expect(cell(35).words).toEqual([GATO, CACA]);
    expect(Date.now() - get().game!.since).toBeGreaterThanOrEqual(5000);
  });

  it('no saguão não há grade nem cursor', () => {
    welcome({ ...room(), phase: 'lobby', game: null });
    expect(get()).toMatchObject({ phase: 'lobby', game: null, sel: null });
  });

  it('numa rodada terminada mostra o tempo final', () => {
    welcome({ ...room(), phase: 'finished' });
    expect(get().game!.took).toBe(5000);
  });

  it('o que deu trabalho e os votos ficam ao reconectar, e não passam para outra mesa', () => {
    welcome();
    apply({ t: 'help', word: TREM, by: 'bia' });
    useStore.setState({ ratings: { [TEMPO]: 'boa' } });
    welcome();
    expect(troubled(get())).toEqual([TREM]);
    expect(get().ratings).toEqual({ [TEMPO]: 'boa' });
    welcome({ ...room(), code: 'LAGO' }, 'caio');
    expect(troubled(get())).toEqual([]);
    expect(get().ratings).toEqual({});
  });

  it('quem reconecta na mesma partida mantém o cursor; em outra partida, não', () => {
    welcome();
    select(36, 'A');
    const { id } = get().game!;
    welcome(room({ written: { [TREM]: 'TREM' } }));
    expect(get().sel).toEqual({ cell: 36, dir: 'A' });
    expect(get().game!.id).toBe(id);
    expect(wordText(TREM)).toBe('TREM');
    const other = room();
    other.game!.puzzle.words = other.game!.puzzle.words.map((w) => ({ ...w, clue: `${w.clue}?` }));
    welcome(other);
    expect(get().sel).toEqual({ cell: 5, dir: 'A' });
    expect(get().game!.id).not.toBe(id);
  });
});

describe('letras', () => {
  beforeEach(() => welcome());

  it('letra de outra pessoa aparece com o lápis dela, e some quando ela apaga', () => {
    apply({ t: 'cell', cell: 34, ch: 'G', by: 'bia' });
    expect(cell(34)).toMatchObject({ ch: 'G', pen: 6 });
    apply({ t: 'cell', cell: 34, ch: '', by: 'bia' });
    expect(cell(34)).toMatchObject({ ch: '', pen: null });
    expect(fx).toEqual([
      { t: 'place', cell: 34, mine: false },
      { t: 'erase', cell: 34, mine: false },
    ]);
  });

  it('o eco da própria letra não pisca nem desfaz letra mais nova', () => {
    select(5, 'A');
    type('X');
    select(5, 'A');
    type('T');
    fx.length = 0;
    apply({ t: 'cell', cell: 5, ch: 'X', by: 'ana' });
    expect(cell(5).ch).toBe('T');
    apply({ t: 'cell', cell: 5, ch: 'T', by: 'ana' });
    expect(cell(5).ch).toBe('T');
    expect(fx).toEqual([]);
  });

  it('letra alheia que chega antes do eco perde para a minha; depois dele, vale', () => {
    select(5, 'A');
    type('T');
    apply({ t: 'cell', cell: 5, ch: 'B', by: 'bia' });
    expect(cell(5).ch).toBe('T');
    apply({ t: 'cell', cell: 5, ch: 'T', by: 'ana' });
    apply({ t: 'cell', cell: 5, ch: 'B', by: 'bia' });
    expect(cell(5)).toMatchObject({ ch: 'B', pen: 6 });
  });

  it('dica revelada trava a casa, gasta uma dica e vence a letra ainda sem eco', () => {
    select(5, 'A');
    type('X');
    apply({ t: 'hint', cell: 5, ch: 'T', by: 'bia', hints: 2 });
    expect(cell(5)).toMatchObject({ ch: 'T', locked: true, pen: null, color: null });
    expect(get().game!.hints).toBe(2);
    // O servidor recusa a letra atrasada devolvendo a certa.
    apply({ t: 'cell', cell: 5, ch: 'T', by: 'ana' });
    expect(cell(5).ch).toBe('T');
  });

  it('a marca de erro some quando alguém mexe em qualquer casa da palavra', () => {
    const wrong = () => {
      welcome(room({ written: { [TEMPO]: 'TEMPA', [GATO]: 'GATA' }, wrong: [TEMPO, GATO] }));
      expect(get().game!.wrong).toEqual([TEMPO, GATO]);
    };
    wrong();
    select(9, 'A');
    type('O');
    expect(get().game!.wrong).toEqual([GATO]);
    wrong();
    select(37, 'A');
    erase();
    expect(get().game!.wrong).toEqual([TEMPO]);
    wrong();
    apply({ t: 'cell', cell: 7, ch: 'N', by: 'bia' });
    expect(get().game!.wrong).toEqual([GATO]);
    wrong();
    apply({ t: 'hint', cell: 37, ch: 'O', by: 'bia', hints: 2 });
    expect(get().game!.wrong).toEqual([TEMPO]);
  });

  it('só há palpite a conferir com palavra completa e ainda não derrubada', () => {
    expect(hasGuess(get())).toBe(false);
    welcome(room({ written: { [TEMPO]: 'TEMPA' } }));
    expect(hasGuess(get())).toBe(true);
    welcome(room({ written: { [TEMPO]: 'TEMPA' }, wrong: [TEMPO] }));
    expect(hasGuess(get())).toBe(false);
    welcome(room({ solved: { [TEMPO]: 'TEMPO' } }));
    expect(hasGuess(get())).toBe(false);
  });
});

describe('mesa', () => {
  beforeEach(() => welcome());

  it('o voto abre com prazo, atualiza sem novo aviso e fecha', () => {
    apply({ t: 'vote', vote: { ids: ['bia'], need: 2, full: false, ms: 30_000 } });
    const { vote } = get();
    expect(vote).toMatchObject({ ids: ['bia'], need: 2, full: false });
    expect(Math.abs(vote!.until - Date.now() - 30_000)).toBeLessThan(1000);
    apply({ t: 'vote', vote: { ids: ['bia', 'ana'], need: 3, full: false, ms: 29_000 } });
    expect(get().vote!.ids).toEqual(['bia', 'ana']);
    expect(heard('vote')).toHaveLength(1);
    apply({ t: 'vote', vote: null });
    expect(get().vote).toBeNull();
  });

  it('conta como não lida só a fala dos outros com o chat fechado', () => {
    apply({ t: 'chat', msg: talk(1, 'chat', 'bia') });
    apply({ t: 'chat', msg: talk(2, 'help', 'bia') });
    apply({ t: 'chat', msg: talk(3, 'chat', 'ana') });
    apply({ t: 'chat', msg: talk(4, 'event', 'bia') });
    expect(get().unread).toBe(2);
    useStore.setState({ chatVisible: true, unread: 0 });
    apply({ t: 'chat', msg: talk(5, 'chat', 'bia') });
    expect(get().unread).toBe(0);
    expect(get().chat.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('acompanha quem chega, quem sai e quem é anfitrião', () => {
    apply({ t: 'player', player: person('caio', 1) });
    apply({ t: 'left', id: 'ana' });
    apply({ t: 'host', id: 'bia' });
    expect(get().players.map((p) => p.id)).toEqual(['bia', 'caio']);
    expect(get().host).toBe('bia');
  });
});

describe('revelação', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    welcome(room({ written: { [TEMPO]: 'TEMPO', [GATO]: 'GATA', [TREM]: 'TREM' } }));
    fx.length = 0;
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  const judge = (...items: Verdict[]) => apply({ t: 'verdict', items });
  /** Adianta o relógio até a condição valer. */
  function until(ok: () => boolean) {
    for (let ms = 0; !ok(); ms += 10) {
      if (ms > 120_000) throw new Error('nunca aconteceu');
      vi.advanceTimersByTime(10);
    }
  }
  const shown = (at: number) => until(() => get().reveal?.at === at && get().reveal!.shown);
  const over = () => until(() => !get().reveal);

  it('cada item vira na sua vez, depois do suspense', () => {
    const seen: string[] = [];
    const stop = useStore.subscribe(
      (s, old) =>
        s.reveal &&
        s.reveal !== old.reveal &&
        seen.push(`${s.reveal.at}${s.reveal.shown ? ' virou' : ''}`),
    );
    judge(right(TEMPO, 'tempo'), bad(GATO, 'GATA'), right(TREM, 'trem'));
    expect(cell(5).locked).toBe(false);
    shown(0);
    expect([cell(5).locked, get().game!.wrong, cell(19).locked]).toEqual([true, [], false]);
    shown(1);
    expect([get().game!.wrong, cell(19).locked]).toEqual([[GATO], false]);
    expect(activeGrid(get())).toBe(1);
    shown(2);
    expect(cell(19).locked).toBe(true);
    over();
    stop();
    expect(seen).toEqual(['-1', '0', '0 virou', '1', '1 virou', '2', '2 virou']);
  });

  it('a palavra certa trava as casas com a cor do dono, sem repintar o que já tinha cor', () => {
    welcome(
      room({ solved: { [TEMPO]: 'TEMPO' }, written: { [CACA]: 'CACA' }, hinted: { 39: 'C' } }),
    );
    judge(right(CACA, 'caça', ANA), right(AMOR, 'amor', ANA));
    over();
    expect(wordText(CACA)).toBe('CACA');
    for (const i of cellsOfWord(CACA))
      expect(cell(i)).toMatchObject({ locked: true, color: ANA.color });
    expect(cell(7).color).toBe(BIA.color);
    expect(get().game!.puzzle.words[CACA]).toMatchObject({ answer: 'caça', color: ANA.color });
  });

  it('a palavra que a mesa abriu entra na grade sem dono nem pontos, e a tela pergunta da dica', () => {
    welcome(room({ written: { [TEMPO]: 'TEMPO', [GATO]: 'GATA' }, wrong: [GATO] }));
    apply({ t: 'help', word: TREM, by: 'bia' });
    judge({ ...right(GATO, 'gato'), by: null, gains: [], opened: true });
    shown(0);
    expect(get().asking).toBeNull();
    over();
    expect(wordText(GATO)).toBe('GATO');
    for (const i of cellsOfWord(GATO))
      expect(cell(i)).toMatchObject({ locked: true, color: null, pen: null });
    expect(get()).toMatchObject({ asking: GATO, game: { wrong: [] } });
    expect(player('bia')!.score).toBe(BIA.score);
    expect(heard('solve')).toEqual([]);
    // No fim, as abertas vêm antes das que só deram trabalho.
    expect(troubled(get())).toEqual([GATO, TREM]);
  });

  it('o prazo do voto que chegou durante a revelação já vem descontado', () => {
    judge(right(TEMPO, 'tempo'));
    const from = Date.now();
    apply({ t: 'vote', vote: { ids: [], need: 2, full: true, ms: 7500 } });
    over();
    expect(Date.now()).toBeGreaterThan(from);
    expect(get().vote!.until).toBe(from + 7500);
  });

  it('a palavra errada entra em wrong e continua editável', () => {
    judge(bad(GATO, 'GATA'));
    over();
    expect(get().game!.wrong).toEqual([GATO]);
    expect(get().game!.puzzle.words[GATO].answer).toBeUndefined();
    select(37, 'A');
    type('O');
    expect(get().game!.wrong).toEqual([]);
    expect(wordText(GATO)).toBe('GATO');
  });

  it('o placar sobe com cada palavra e termina no valor do servidor', () => {
    judge(right(TEMPO, 'tempo', BIA, 50), right(TREM, 'trem', BIA, 40));
    apply({ t: 'player', player: { ...BIA, score: 95, words: 2 } });
    expect(player('bia')).toMatchObject({ score: 0, words: 0 });
    shown(0);
    expect(player('bia')!.score).toBe(50);
    shown(1);
    expect(player('bia')).toMatchObject({ score: 90, words: 0 });
    over();
    expect(player('bia')).toMatchObject({ score: 95, words: 2 });
  });

  it('presença, voz e conversa valem na hora', () => {
    judge(right(TEMPO, 'tempo'));
    apply({ t: 'player', player: { ...BIA, score: 50, online: false } });
    expect(player('bia')).toMatchObject({ online: false, score: 0 });
    apply({ t: 'player', player: { ...BIA, score: 50, voice: 'on' } });
    expect(player('bia')).toMatchObject({ online: true, voice: 'on', score: 0 });
    apply({ t: 'player', player: person('caio', 1) });
    expect(player('caio')).toBeDefined();
    apply({ t: 'chat', msg: talk(1, 'chat', 'bia') });
    expect(get().chat).toHaveLength(1);
  });

  it('eventos do chat, fim e volta ao saguão esperam a revelação acabar', () => {
    judge(right(TEMPO, 'tempo'));
    const late: ServerMsg[] = [
      { t: 'chat', msg: talk(1, 'event', null) },
      { t: 'finished', elapsed: 9000 },
    ];
    late.forEach(apply);
    shown(0);
    expect(get()).toMatchObject({ chat: [], phase: 'playing', game: { took: null } });
    expect(heard('finish')).toHaveLength(0);
    over();
    expect(get()).toMatchObject({ phase: 'finished', game: { took: 9000 } });
    expect(get().chat).toHaveLength(1);
    expect(heard('finish')).toHaveLength(1);

    judge(right(TREM, 'trem'));
    apply({ t: 'lobby' });
    shown(0);
    expect(get().game).not.toBeNull();
    over();
    expect(get()).toMatchObject({ phase: 'lobby', game: null, sel: null });
  });

  it('partida nova espera a revelação acabar', () => {
    const { id } = get().game!;
    judge(right(TEMPO, 'tempo'));
    apply({ t: 'game', game: room().game! });
    shown(0);
    expect(get().game!.id).toBe(id);
    over();
    expect(get().game!.id).not.toBe(id);
    expect(wordText(TEMPO)).toBe('_____');
  });

  it('página nova espera a revelação e a comemoração, e mantém a partida', () => {
    const next = room({
      solved: { [TEMPO]: 'TEMPO', [AMOR]: 'AMOR', [TREM]: 'TREM', [TIO]: 'TIO' },
    }).game!;
    const first = {
      ...next,
      puzzle: {
        ...next.puzzle,
        grids: next.puzzle.grids.slice(0, 1),
        words: next.puzzle.words.slice(0, 4).map((w) => (w.id === TIO ? WORDS[TIO] : w)),
      },
      cells: next.cells.filter((c) => c.i < 30),
    };
    welcome({ ...room(), game: first });
    const { id, since } = get().game!;
    apply({ t: 'verdict', items: [right(TIO, 'TIO')] });
    apply({ t: 'page', game: next });
    // Quem já virou a página pode pedir ajuda nela, e escrever nela, antes de esta tela chegar lá.
    expect(() => apply({ t: 'help', word: GATO, by: 'bia' })).not.toThrow();
    apply({ t: 'cursor', id: 'ana', cell: cellsOfWord(TIO)[0], dir: 'D' });
    apply({ t: 'cursor', id: 'bia', cell: cellsOfWord(GATO)[0], dir: 'A' });
    apply({ t: 'cell', cell: cellsOfWord(GATO)[0], ch: 'G', by: 'bia' });
    vi.advanceTimersByTime(1000);
    expect(get().game!.puzzle.grids).toHaveLength(1);
    vi.advanceTimersByTime(8000);
    expect(fx.filter((f) => f.t === 'page')).toHaveLength(1);
    expect(get().reveal).toBeNull();
    expect(get().game).toMatchObject({ id, since });
    expect(get().game!.puzzle.grids).toHaveLength(2);
    expect(get().sel!.cell).toBeGreaterThanOrEqual(30);
    expect(wordText(GATO)).toBe('G___');
    // O cursor velho some; o de quem já está na página nova fica.
    expect(player('ana')!.cursor).toBeNull();
    expect(player('bia')!.cursor).toMatchObject({ dir: 'A' });
  });

  it('outra conferência que chega no meio é mostrada em seguida, e o que veio depois dela espera mais', () => {
    judge(right(TEMPO, 'tempo'));
    judge(bad(GATO, 'GATA'));
    apply({ t: 'finished', elapsed: 9000 });
    until(() => get().reveal?.items[0].word === GATO);
    expect(get()).toMatchObject({ phase: 'playing', game: { wrong: [] } });
    over();
    expect(get()).toMatchObject({ phase: 'finished', game: { wrong: [GATO] } });
  });

  it('a conferência é curta: poucos palpites em instantes, e o erro para o bastante para ser lido', () => {
    const took = (...items: Verdict[]) => {
      const start = Date.now();
      judge(...items);
      over();
      return Date.now() - start;
    };
    expect(took(right(TEMPO, 'tempo'))).toBeLessThan(2500);
    judge(bad(GATO, 'GATA'));
    shown(0);
    vi.advanceTimersByTime(900);
    expect(get().reveal).toMatchObject({ at: 0, shown: true });
    over();
  });

  it('com muitos palpites, as certas passam primeiro e os erros fecham', () => {
    const some = Array.from({ length: 11 }, (_, k) =>
      k % 4 ? right(TEMPO, 'tempo') : bad(GATO, 'GATA'),
    );
    judge(...some);
    expect(get().reveal!.items.map((v) => v.ok)).toEqual([
      ...Array(8).fill(true),
      ...Array(3).fill(false),
    ]);
    over();
  });

  it('uma rodada com 120 palavras termina em menos de 10 segundos', () => {
    const words = Array.from({ length: 120 }, (_, id) => ({
      id,
      on: 0,
      dir: 'A' as const,
      row: id,
      col: 1,
      len: 11,
      clue: `${id}`,
    }));
    const view = room();
    view.game!.puzzle = {
      pages: ['inteira'],
      themes: ['dev'],
      grids: [{ w: 12, h: 120, page: 0, at: 0 }],
      words,
    };
    view.game!.cells = words.flatMap((w) =>
      Array.from({ length: 11 }, (_, k) => ({
        i: w.row * 12 + 1 + k,
        ch: 'A',
        locked: false,
        color: null,
        pen: 6,
      })),
    );
    welcome(view);
    const start = Date.now();
    judge(...words.map((w) => right(w.id, 'A'.repeat(11))));
    over();
    expect(Date.now() - start).toBeLessThan(10_000);
    expect(get().game!.puzzle.words.every((w) => w.answer)).toBe(true);
  });

  it.each([
    ['no suspense', () => {}],
    ['com uma palavra à mostra', () => shown(0)],
  ])('reconectar no meio da revelação (%s) não deixa temporizador vivo', (_, wait) => {
    select(36, 'A');
    judge(right(TEMPO, 'tempo'), bad(GATO, 'GATA'));
    apply({ t: 'finished', elapsed: 9000 });
    wait();
    welcome(room({ solved: { [TEMPO]: 'TEMPO' }, written: { [GATO]: 'GATA' }, wrong: [GATO] }));
    expect(vi.getTimerCount()).toBe(0);
    const after = get();
    expect(after).toMatchObject({
      reveal: null,
      phase: 'playing',
      sel: { cell: 36, dir: 'A' },
      game: { wrong: [GATO] },
    });
    vi.advanceTimersByTime(60_000);
    expect(get()).toBe(after);
  });

  // store.ts, apply(): o 'player' guardado é reaplicado depois do 'left', que valeu na hora, e traz a pessoa de volta.
  it('quem sai durante a revelação não volta quando ela acaba', () => {
    judge(right(TEMPO, 'tempo'));
    apply({ t: 'player', player: { ...BIA, score: 50 } });
    apply({ t: 'left', id: 'bia' });
    expect(player('bia')).toBeUndefined();
    over();
    expect(player('bia')).toBeUndefined();
  });

  // store.ts, apply(): o 'player' guardado traz o cursor antigo e passa por cima do 'cursor' que valeu na hora.
  it('o cursor que alguém moveu durante a revelação não volta atrás', () => {
    judge(right(TEMPO, 'tempo'));
    apply({ t: 'player', player: { ...BIA, cursor: { cell: 5, dir: 'A' } } });
    apply({ t: 'cursor', id: 'bia', cell: 34, dir: 'A' });
    over();
    expect(player('bia')!.cursor).toEqual({ cell: 34, dir: 'A' });
  });

  // store.ts, case 'cell': o eco com a mesma letra retorna antes de clearWrong, mas o servidor já tirou a marca.
  it('letra digitada enquanto o resultado vinha a caminho desmarca a palavra errada', () => {
    select(37, 'A');
    type('O');
    judge(bad(GATO, 'GATA')); // conferida antes de a letra chegar ao servidor
    apply({ t: 'cell', cell: 37, ch: 'O', by: 'ana' });
    over();
    expect(wordText(GATO)).toBe('GATO');
    expect(get().game!.wrong).toEqual([]);
  });
});
