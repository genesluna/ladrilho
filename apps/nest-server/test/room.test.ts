import { SCENERIES, type ServerMsg, type ThemeId } from '@ladrilho/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Room, type MatchRecord } from '../src/game/room.ts';
import { readWords } from '../src/words/files.ts';

const bank = readWords();
const deal = {
  main: bank.dev,
  filler: Object.entries(bank).flatMap(([theme, list]) => (theme === 'dev' ? [] : list)),
};

let log: { to: string; msg: ServerMsg }[];
let room: Room;
let finished: MatchRecord[];
let opened: unknown[][];
let rated: unknown[][];
const got = <T extends ServerMsg['t']>(to: string, t: T) =>
  log.filter((l) => l.to === to && l.msg.t === t).map((l) => l.msg as Extract<ServerMsg, { t: T }>);

beforeEach(() => {
  log = [];
  finished = [];
  opened = [];
  rated = [];
  // Um código que nunca é resposta: MESA está no banco e passaria por solução vazada.
  room = new Room('XKQZ', {
    send: (to, msg) => log.push({ to, msg: structuredClone(msg) }),
    deal: async () => deal,
    onFinished: (m) => finished.push(m),
    onOpened: (...args) => opened.push(args),
    onRated: (...args) => rated.push(args),
  });
  room.add('ana', 'Ana', 0, 5);
  room.add('bia', 'Bia', 0, 5);
  room.handle('ana', {
    t: 'options',
    themes: ['dev', 'qa', 'gestao'],
    pages: ['dividida'],
    level: 2,
  });
});

const longest = () => room.solution().reduce((a, b) => (b.grid.length > a.grid.length ? b : a));

function type(who: string, cells: number[], word: string) {
  cells.forEach((cell, k) => room.handle(who, { t: 'set', cell, ch: word[k] }));
}

/** Preenche uma página inteira e espera a conferência automática. */
function finishPage(page: number) {
  vi.useFakeTimers();
  for (const w of room.solution().filter((x) => x.page === page)) type('ana', w.cells, w.grid);
  vi.advanceTimersByTime(6000);
  vi.useRealTimers();
}

describe('sala', () => {
  it('não repete cor nem bicho e só o anfitrião começa', async () => {
    expect(room.players.get('bia')).toMatchObject({ color: 1, avatar: 6 });
    room.handle('bia', { t: 'start' });
    expect(room.phase).toBe('lobby');
    room.handle('ana', { t: 'start' });
    // Montar a grade passa de um segundo, o limite padrão, numa máquina lenta.
    await vi.waitFor(() => expect(room.phase).toBe('playing'), { timeout: 10_000 });
  });

  it('sorteia o cenário na criação da mesa e entre as partidas, nunca durante', async () => {
    const drawn = room.view().draw;
    await room.start();
    expect(room.view().draw).toBe(drawn);
    finishPage(0);
    expect(room.phase).toBe('finished');
    expect(room.view().draw).toBe(drawn);

    room.handle('ana', { t: 'lobby' });
    const next = room.view().draw;
    expect(next % SCENERIES.length).not.toBe(drawn % SCENERIES.length);
    expect(got('bia', 'options').at(-1)!.draw).toBe(next);

    await room.start();
    expect(room.view().draw).toBe(next);
    finishPage(0);
    await room.start();
    expect(room.view().draw).not.toBe(next);
  });

  it('nunca envia a solução ao cliente', async () => {
    await room.start();
    const sent = JSON.stringify(log) + JSON.stringify(room.view());
    for (const w of room.solution()) expect(sent).not.toContain(`"${w.grid}"`);
    expect(sent).not.toContain('"grid"');
    expect(sent).not.toContain('"full"');
  });

  /** Os dois votam: com duas pessoas, a maioria é unanimidade. */
  const check = () => (room.handle('ana', { t: 'check' }), room.handle('bia', { t: 'check' }));

  it('aceita palpite errado sem avisar ninguém', async () => {
    await room.start();
    const w = longest();
    log = [];
    type('ana', w.cells, w.grid.slice(0, -1) + (w.grid.at(-1) === 'X' ? 'Y' : 'X'));
    type('ana', w.cells, w.grid);
    const kinds = new Set(log.map((l) => l.msg.t));
    expect([...kinds]).toEqual(['cell']);
    expect(room.players.get('ana')!.score).toBe(0);
    expect(room.view().game!.cells.some((c) => c.locked)).toBe(false);
  });

  it('confere por maioria, pontua o dono do palpite e dá assistência', async () => {
    await room.start();
    const w = longest();
    type('bia', w.cells.slice(0, 2), w.grid);
    type('ana', w.cells.slice(2), w.grid.slice(2));
    room.handle('ana', { t: 'check' });
    expect(got('bia', 'vote').at(-1)!.vote).toMatchObject({ ids: ['ana'], need: 2, full: false });
    expect(got('bia', 'verdict')).toHaveLength(0);
    room.handle('bia', { t: 'check' });
    expect(got('bia', 'verdict')[0].items).toMatchObject([{ word: w.id, ok: true, by: 'ana' }]);
    expect(room.players.get('ana')!.score).toBe(w.grid.length * 10);
    expect(room.players.get('bia')).toMatchObject({ score: 10, assists: 2 });
    // Casa confirmada não muda mais.
    room.handle('bia', { t: 'set', cell: w.cells[0], ch: '' });
    expect(room.view().game!.cells.find((c) => c.i === w.cells[0])!.ch).toBe(w.grid[0]);
  });

  it('no empate, o palpite é de quem tem a primeira letra mais adiante na palavra, não de quem escreveu por último', async () => {
    await room.start();
    const w = room.solution().find((x) => x.grid.length % 2 === 0)!;
    const half = w.grid.length / 2;
    type('bia', w.cells.slice(half), w.grid.slice(half));
    type('ana', w.cells.slice(0, half), w.grid);
    check();
    expect(got('ana', 'verdict')[0].items).toMatchObject([
      { word: w.id, ok: true, by: 'bia', color: 1 },
    ]);
    expect(room.players.get('bia')).toMatchObject({
      words: 1,
      score: w.grid.length * 10,
      assists: 0,
    });
    expect(room.players.get('ana')).toMatchObject({ words: 0, score: half * 5, assists: half });
  });

  it('derruba o palpite errado, diz de quem era e deixa corrigir', async () => {
    await room.start();
    const w = longest();
    const bad = w.grid.slice(0, -1) + (w.grid.at(-1) === 'X' ? 'Y' : 'X');
    type('bia', w.cells, bad);
    check();
    const item = got('ana', 'verdict')[0].items[0];
    expect(item).toMatchObject({ ok: false, text: bad, by: 'bia', name: 'Bia' });
    expect(JSON.stringify(got('ana', 'verdict'))).not.toContain(w.grid);
    expect(room.players.get('bia')).toMatchObject({ misses: 1, score: 0 });
    expect(room.view().game!.wrong).toEqual([w.id]);
    // Conferir de novo sem mudar nada não conta outra vez.
    check();
    expect(room.players.get('bia')!.misses).toBe(1);
    room.handle('ana', { t: 'set', cell: w.cells.at(-1)!, ch: w.grid.at(-1)! });
    expect(room.view().game!.wrong).toEqual([]);
    check();
    expect(room.players.get('bia')!.words).toBe(1);
  });

  it('se alguém sai, a maioria é recontada', async () => {
    await room.start();
    const w = longest();
    type('ana', w.cells, w.grid);
    room.handle('ana', { t: 'check' });
    room.setOnline('bia', false);
    expect(got('ana', 'verdict')).toHaveLength(1);
  });

  it('limita as revelações e não paga por letra revelada', async () => {
    await room.start();
    const w = longest();
    room.handle('ana', { t: 'hint', cell: w.cells[0] });
    type('ana', w.cells.slice(1), w.grid.slice(1));
    check();
    expect(room.players.get('ana')!.score).toBe((w.grid.length - 1) * 10);
    const free = room.view().game!.cells.filter((c) => !c.locked);
    free.slice(0, 5).forEach((c) => room.handle('bia', { t: 'hint', cell: c.i }));
    expect(room.view().game!.hints).toBe(0);
    expect(got('ana', 'hint')).toHaveLength(4);
  });

  it('a mesa vê a resposta de uma palavra só com a maioria, e ninguém pontua por ela', async () => {
    await room.start();
    const w = longest();
    const word = () => room.view().game!.puzzle.words[w.id];
    room.handle('ana', { t: 'open', word: w.id });
    expect(got('bia', 'vote').at(-1)!.vote).toMatchObject({ ids: ['ana'], need: 2, word: w.id });
    expect(got('bia', 'verdict')).toHaveLength(0);
    // Um voto é para uma coisa só: pedir outra palavra ou a conferência não conta como apoio.
    room.handle('bia', { t: 'open', word: room.solution().find((x) => x.id !== w.id)!.id });
    type('bia', w.cells, 'X'.repeat(w.grid.length));
    room.handle('bia', { t: 'check' });
    expect(word().answer).toBeUndefined();
    room.handle('bia', { t: 'open', word: w.id });
    expect(got('bia', 'verdict').at(-1)!.items).toMatchObject([
      { word: w.id, ok: true, opened: true, gains: [] },
    ]);
    expect(word()).toMatchObject({ opened: true });
    const cells = new Map(room.view().game!.cells.map((c) => [c.i, c]));
    expect(w.cells.map((i) => cells.get(i)!.ch).join('')).toBe(w.grid);
    expect(w.cells.every((i) => cells.get(i)!.locked)).toBe(true);
    expect(
      [...room.players.values()].every((p) => p.score === 0 && p.words === 0 && p.misses === 0),
    ).toBe(true);
  });

  it('só dá para opinar sobre a dica de uma palavra já resolvida, e a mesa não fica sabendo', async () => {
    await room.start();
    const w = longest();
    const word = { grid: w.grid, clue: room.view().game!.puzzle.words[w.id].clue };
    const themes = room.view().game!.puzzle.themes;
    room.handle('ana', { t: 'rate', word: w.id, rating: 'confusa' });
    expect(rated).toEqual([]);
    for (const who of ['ana', 'bia']) room.handle(who, { t: 'open', word: w.id });
    expect(opened).toEqual([[word]]);
    const sent = log.length;
    room.handle('ana', { t: 'rate', word: w.id, rating: 'confusa' });
    room.handle('ana', { t: 'rate', word: w.id, rating: 'pessima' as never });
    room.handle('ana', { t: 'rate', word: '__proto__' as never, rating: 'boa' });
    expect(rated).toEqual([['ana', word, themes, 'confusa']]);
    expect(log).toHaveLength(sent);
  });

  it('com a opção desligada, ninguém vê a resposta, nem com todos os votos', async () => {
    room.handle('ana', {
      t: 'options',
      themes: ['dev'],
      pages: ['dividida'],
      level: 2,
      allowOpen: false,
    });
    expect(got('bia', 'options').at(-1)).toMatchObject({ allowOpen: false });
    await room.start();
    const w = longest();
    for (const who of ['ana', 'bia']) room.handle(who, { t: 'open', word: w.id });
    expect(got('bia', 'verdict')).toHaveLength(0);
    expect(room.view().game!.puzzle.words[w.id].answer).toBeUndefined();
  });

  it('abrir uma palavra com a grade cheia só chama a conferência se sobrou palpite para julgar', async () => {
    await room.start();
    vi.useFakeTimers();
    // Duas palavras que não se cruzam, erradas numa casa que é só delas.
    const all = room.solution();
    const own = (w: (typeof all)[number]) =>
      w.cells.findIndex((i) => all.every((x) => x === w || !x.cells.includes(i)));
    const [w, other] = all.filter((x) => own(x) >= 0);
    for (const x of all) type('ana', x.cells, x.grid);
    for (const x of [w, other]) type('ana', [x.cells[own(x)]], x.grid[own(x)] === 'X' ? 'Z' : 'X');
    vi.advanceTimersByTime(6000);
    expect(room.view().game!.wrong).toEqual([w.id, other.id]);
    for (const who of ['ana', 'bia']) room.handle(who, { t: 'open', word: w.id });
    expect(room.view().game!).toMatchObject({ wrong: [other.id], vote: null });
    vi.useRealTimers();
  });

  it('com a grade cheia, a mesa vê a resposta aberta e ainda tem a pausa para corrigir os cruzamentos', async () => {
    await room.start();
    vi.useFakeTimers();
    const all = room.solution();
    // A casa trocada derruba as duas palavras que passam por ela.
    const w = all.find((x) =>
      x.cells.some((i) => all.some((y) => y !== x && y.cells.includes(i))),
    )!;
    const at = w.cells.findIndex((i) => all.some((y) => y !== w && y.cells.includes(i)));
    for (const x of all) type('ana', x.cells, x.grid);
    type('ana', [w.cells[at]], w.grid[at] === 'X' ? 'Z' : 'X');
    vi.advanceTimersByTime(6000);
    for (const who of ['ana', 'bia']) room.handle(who, { t: 'open', word: w.id });
    vi.advanceTimersByTime(7000);
    expect(room.view().game!.vote).toMatchObject({ full: true });
    vi.advanceTimersByTime(1000);
    expect(room.phase).toBe('finished');
    vi.useRealTimers();
  });

  it('uma palavra que ninguém acerta não prende a rodada', async () => {
    await room.start();
    const w = longest();
    for (const who of ['ana', 'bia']) room.handle(who, { t: 'open', word: w.id });
    finishPage(0);
    expect(room.phase).toBe('finished');
    expect(finished).toHaveLength(1);
    expect(room.players.get('ana')!.words).toBe(room.solution().length - 1);
  });

  it('com a grade cheia, confere sozinha depois de uma pausa que qualquer mudança adia', async () => {
    await room.start();
    vi.useFakeTimers();
    try {
      const all = room.solution();
      for (const w of all) type('bia', w.cells, w.grid);
      expect(got('ana', 'vote').at(-1)!.vote).toMatchObject({ full: true });
      vi.advanceTimersByTime(3000);
      room.handle('ana', { t: 'set', cell: all[0].cells[0], ch: '' });
      vi.advanceTimersByTime(10_000);
      expect(room.phase).toBe('playing');
      room.handle('ana', { t: 'set', cell: all[0].cells[0], ch: all[0].grid[0] });
      vi.advanceTimersByTime(6000);
      expect(room.phase).toBe('finished');
    } finally {
      vi.useRealTimers();
    }
    expect(got('ana', 'finished')).toHaveLength(1);
    expect(finished).toHaveLength(1);
    expect(room.view().game!.cells.every((c) => c.locked && c.color !== null)).toBe(true);
  });

  it('monta a rodada com as páginas pedidas, sem repetir palavra entre as grades', async () => {
    room.handle('bia', { t: 'options', themes: ['dev'], pages: ['inteira'], level: 2 }); // só o anfitrião escolhe
    expect(room.pages).toEqual(['dividida']);
    room.handle('ana', {
      t: 'options',
      themes: ['qa', 'dev', 'qa', 'nada'] as never,
      pages: ['dividida'],
      level: 2,
    });
    expect(room.themes).toEqual(['dev', 'qa']);
    room.handle('ana', { t: 'options', themes: ['dev', 'mistura'], pages: ['dividida'], level: 2 });
    expect(room.themes).toEqual(['mistura']);
    room.handle('ana', { t: 'options', themes: ['dev'], pages: ['inteira', 'dividida'], level: 2 });
    await room.start();
    finishPage(0);
    const { grids, words } = room.view().game!.puzzle;
    expect(grids.map((g) => [g.page, g.w, g.h, g.at])).toEqual([
      [0, 11, 15, 0],
      [1, 11, 7, 165],
      [1, 11, 7, 242],
    ]);
    expect(new Set(words.map((w) => w.on))).toEqual(new Set([0, 1, 2]));
    const all = room.solution().map((w) => w.grid);
    expect(new Set(all).size).toBe(all.length);
    // As casas de grades diferentes nunca se misturam.
    for (const w of room.solution())
      expect(new Set(w.cells.map((i) => (i < 165 ? 0 : i < 242 ? 1 : 2))).size).toBe(1);
  });

  it('abre uma página por vez, só quando a atual está toda certa, e nada da próxima vaza antes', async () => {
    room.handle('ana', { t: 'options', themes: ['dev'], pages: ['dividida', 'inteira'], level: 2 });
    log = [];
    await room.start();
    const later = room.solution().filter((w) => w.page === 1);
    const game = () => room.view().game!;
    const hidden = () => {
      const sent = JSON.stringify(log) + JSON.stringify(room.view());
      for (const w of later) expect(sent).not.toContain(JSON.stringify(w.clue));
      expect(game().puzzle.pages).toEqual(['dividida', 'inteira']);
      expect(game().puzzle.grids.map((g) => g.page)).toEqual([0, 0]);
      expect(game().cells.some((c) => later[0].cells.includes(c.i))).toBe(false);
    };
    hidden();
    // Mexer na página fechada não faz nada.
    const before = log.length;
    room.handle('bia', { t: 'set', cell: later[0].cells[0], ch: 'A' });
    room.handle('bia', { t: 'hint', cell: later[0].cells[0] });
    room.handle('bia', { t: 'help', word: later[0].id });
    expect(log).toHaveLength(before);
    expect(game().hints).toBe(4);

    // Página cheia com um erro: confere, mas não vira.
    vi.useFakeTimers();
    const first = room.solution().filter((w) => w.page === 0);
    const slip = first[0].cells[0];
    for (const w of first) type('bia', w.cells, w.grid);
    room.handle('bia', { t: 'set', cell: slip, ch: first[0].grid[0] === 'X' ? 'Y' : 'X' });
    vi.advanceTimersByTime(6000);
    expect(
      got('ana', 'verdict')
        .at(-1)!
        .items.some((i) => !i.ok),
    ).toBe(true);
    hidden();
    room.handle('bia', { t: 'set', cell: slip, ch: first[0].grid[0] });
    vi.advanceTimersByTime(6000);
    vi.useRealTimers();

    expect(got('ana', 'page')).toHaveLength(1);
    expect(room.phase).toBe('playing');
    expect(game().puzzle.grids.map((g) => g.page)).toEqual([0, 0, 1]);
    expect(game().hints).toBe(7);
    const sent = JSON.stringify(log);
    for (const w of later) expect(sent).not.toContain(`"${w.grid}"`);
    finishPage(1);
    expect(room.phase).toBe('finished');
    expect(finished).toHaveLength(1);
  });

  it('troca de bicho só fora da partida e sem roubar o de ninguém', async () => {
    room.handle('bia', { t: 'look', color: 0, avatar: 5 });
    expect(room.players.get('bia')).toMatchObject({ color: 1, avatar: 6 });
    room.handle('bia', { t: 'look', color: 7, avatar: 99 });
    expect(room.players.get('bia')).toMatchObject({ color: 7, avatar: 99 });
    await room.start();
    room.handle('bia', { t: 'look', color: 3, avatar: 1 });
    expect(room.players.get('bia')).toMatchObject({ color: 7, avatar: 99 });
  });

  it('quem chega no meio da partida recebe a grade como está', async () => {
    await room.start();
    const w = longest();
    type('ana', w.cells, w.grid);
    room.add('caio', 'Caio');
    room.handle('caio', { t: 'set', cell: w.cells[0], ch: 'Z' });
    expect(got('ana', 'cell').at(-1)).toMatchObject({ cell: w.cells[0], ch: 'Z', by: 'caio' });
  });

  it('começa com um tema, com vários ou com a Mistura', () => {
    for (const themes of [['dev'], ['dev', 'qa'], ['mistura']] as ThemeId[][]) {
      log = [];
      const table = new Room('TEMA', {
        send: (to, msg) => log.push({ to, msg }),
        deal: async () => deal,
      });
      table.add('ana', 'Ana');
      table.handle('ana', { t: 'options', themes, pages: ['dividida'], level: 2 });
      table.handle('ana', { t: 'start' });
      expect(got('ana', 'dealing')).toHaveLength(1);
      expect(got('ana', 'error')).toEqual([]);
    }
  });

  it('o nível vai para o sorteio e para o histórico, e só vale um que exista', async () => {
    const asked: number[] = [];
    const r = new Room('NIVE', {
      send: () => {},
      deal: async (_t, level) => (asked.push(level), deal),
    });
    r.add('ana', 'Ana');
    r.handle('ana', { t: 'options', themes: ['dev'], pages: ['dividida'], level: 3 });
    r.handle('ana', { t: 'options', themes: ['dev'], pages: ['dividida'], level: 9 as never });
    expect(r.view().level).toBe(3);
    await r.start();
    expect(asked).toEqual([3]);
  });

  it('o convite diz de quem é a mesa e quem está nela, sem nada da partida', async () => {
    await room.start();
    room.setOnline('bia', false);
    expect(room.invitation()).toEqual({
      host: 'Ana',
      phase: 'playing',
      full: false,
      players: [{ name: 'Ana', color: 0, avatar: 5 }],
    });
  });

  it('passa a vez de anfitrião quando ele cai', () => {
    room.setOnline('ana', false);
    expect(room.host).toBe('bia');
  });

  it('quem chega a uma mesa sem ninguém conectado vira anfitrião', () => {
    room.remove('ana');
    room.remove('bia');
    room.add('caio', 'Caio');
    expect(room.host).toBe('caio');

    room.setOnline('caio', false);
    room.add('duda', 'Duda');
    expect(room.host).toBe('duda');
    // Quem volta depois não toma a vez de quem chegou.
    room.setOnline('caio', true);
    expect(room.host).toBe('duda');
  });

  it('resiste a mensagens malformadas', async () => {
    await room.start();
    for (const bad of [
      { t: 'set' },
      { t: 'set', cell: 'x', ch: 5 },
      { t: 'cursor', cell: -1, dir: 'Z' },
      { t: 'help', word: '__proto__' },
      { t: 'chat', text: {} },
      { t: 'options', themes: 'x', pages: ['toString'] },
      { t: 'options', themes: ['dev'], pages: Array(9).fill('inteira') },
      { t: 'options', themes: ['dev'], pages: ['toString'] },
      { t: 'look', color: 'a', avatar: 1e9 },
      { t: '??' },
    ])
      expect(() => room.handle('ana', bad as never)).not.toThrow();
  });
});
