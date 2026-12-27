import { generateSoftly } from '@ladrilho/engine';
import type { Level, ThemeId } from '@ladrilho/shared';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { migrate, type Db } from '../src/db/db.ts';
import { readWords, type Entry } from '../src/words/files.ts';
import { WordsService } from '../src/words/words.service.ts';

let db: Db;
let words: WordsService;
const files = readWords();

beforeAll(async () => {
  db = new PGlite() as unknown as Db;
  await migrate(db);
  await migrate(db); // rodar de novo não pode falhar
  words = new WordsService(db);
  await words.seed(files);
}, 30_000);

/** Quem joga nestes testes, salvo quando o teste diz outra pessoa. */
const US = ['nós'];
const rested = async () => {
  await db.query('delete from seen_clues');
  await db.query('update words set last_used_at = null, clue_used_at = null');
};

describe('palavras no Postgres', () => {
  it('carga repetida não duplica e respeita edição manual', async () => {
    const total = Object.values(files).flat().length;
    expect(await words.seed(files)).toBe(total);
    // Mais de cinco letras: só há uma dica no arquivo, e a edição não esbarra em outra.
    await db.query(
      `update words set clue = 'editada', origin = 'manual' where theme = 'dev' and grid = 'DEPLOY'`,
    );
    expect(await words.seed(files)).toBe(total);
    const { rows } = await db.query(
      `select clue from words where theme = 'dev' and grid = 'DEPLOY'`,
    );
    expect(rows[0].clue).toBe('editada');
  });

  it('desativa o que saiu do arquivo', async () => {
    const less = { ...files, qa: files.qa.slice(1) };
    const total = Object.values(files).flat().length;
    expect(await words.seed(less)).toBe(total - 1);
    expect(await words.seed(files)).toBe(total);
  });

  it('separa as palavras do tema das que só completam a grade', async () => {
    const dealt = await words.deal(['dev']);
    expect(dealt.main.every((e) => e.theme === 'dev')).toBe(true);
    expect(dealt.filler.some((e) => e.theme === 'dev')).toBe(false);
    const mix = await words.deal(['mistura']);
    const craft = mix.main.filter((e) =>
      ['dev', 'qa', 'design', 'gestao'].includes(e.theme),
    ).length;
    expect(craft / mix.main.length).toBeCloseTo(1 / 3, 1);
    const two = await words.deal(['dev', 'arte']);
    expect(new Set(two.main.map((e) => e.theme))).toEqual(new Set(['dev', 'arte']));
  });

  it('o nível decide quais palavras entram e qual dica da mesma palavra vale', async () => {
    const all = async (level: 1 | 2 | 3) => {
      const { main, filler } = await words.deal(['dev'], level);
      return [...main, ...filler] as Entry[];
    };
    expect((await all(1)).some((e) => e.level === 3)).toBe(false);
    const levels = new Map<string, number[]>();
    for (const e of Object.values(files).flat())
      levels.set(e.grid, [...(levels.get(e.grid) ?? []), e.level]);
    for (const level of [1, 3] as const) {
      const { filler } = await words.deal(['dev'], level);
      for (const e of (filler as Entry[]).slice(0, 300))
        expect(e.level).toBe((level === 1 ? Math.min : Math.max)(...levels.get(e.grid)!));
    }
  });

  it('continua montando grades depois de muitas partidas', async () => {
    // Já aconteceu: as curtas iam para o fim da fila e, da segunda partida em diante, nada fechava.
    await words.touch(Object.values(files).flat(), US);
    for (const themes of [['mistura'], ['dev'], ['arte', 'natureza']] as ThemeId[][])
      expect(
        (await generateSoftly(await words.deal(themes, 2, US), { w: 11, h: 15 })).words.length,
      ).toBeGreaterThan(40);
    await rested();
  });

  it('o que saiu perde a preferência e a recupera em dois meses, sem sumir da partida', async () => {
    const word = files.arte.find((e) => e.grid.length === 9)!;
    const fit = async () => {
      const { main, filler } = await words.deal(['arte'], 2, US);
      return [...main, ...filler].find((e) => e.grid === word.grid)!.fit!;
    };
    const before = await fit();
    await words.touch([word], US);
    const tired = await fit();
    const age = (days: number) =>
      db.query(
        `update seen_clues set seen_at = now() - make_interval(days => $2) where grid = $1`,
        [word.grid, days],
      );
    // Cinco semanas: quem joga uma vez por semana ainda se lembra dela.
    await age(35);
    const halfway = await fit();
    await age(61);
    expect([tired < halfway, halfway < before, await fit()]).toEqual([true, true, before]);
    await rested();
  });

  it('entre as que já saíram, volta antes a que saiu há mais tempo', async () => {
    // Numa noite de várias rodadas, o dia não separa quem saiu há uma de quem saiu há dez: a fila de saída separa.
    const count = new Map<string, number>();
    for (const e of Object.values(files).flat()) count.set(e.grid, (count.get(e.grid) ?? 0) + 1);
    // Com uma dica só e o mesmo nível, a preferência das duas parte do mesmo ponto.
    const [old, recent] = files.palavras.filter(
      (e) => e.grid.length === 9 && e.level === 2 && count.get(e.grid) === 1,
    );
    const between = files.palavras.filter((e) => e.grid.length < 9).slice(0, 500);
    const fit = async (word: Entry) => {
      const { main, filler } = await words.deal(['palavras'], 2, US);
      return [...main, ...filler].find((e) => e.grid === word.grid)!.fit!;
    };
    const rest = await fit(old);
    expect(await fit(recent)).toBe(rest);
    await words.touch([old], US);
    await words.touch(between, US);
    await words.touch([recent], US);
    // O relógio do banco de teste anda de milissegundo em milissegundo: sem afastar as saídas, duas seguidas empatam.
    await db.query(`update seen_clues set seen_at = now() - interval '2 hours' where grid = $1`, [
      old.grid,
    ]);
    await db.query(
      `update seen_clues set seen_at = now() - interval '1 hour' where grid = any($1)`,
      [between.map((e) => e.grid)],
    );
    const [far, near] = [await fit(old), await fit(recent)];
    expect(far).toBeLessThan(rest);
    expect(rest - far).toBeLessThan((rest - near) * 0.9);
    await rested();
  });

  it('palavra que volta traz outra dica, até esgotar todas', async () => {
    const own: Entry[] = ['Primeira dica', 'Segunda dica', 'Terceira dica'].map((clue) => ({
      answer: 'Zzz',
      grid: 'ZZZ',
      clue,
      theme: 'curtas',
      level: 2,
    }));
    await words.seed({ curtas: [...files.curtas, ...own] });
    const seen: string[] = [];
    // Duas voltas: na segunda, as dicas saem na mesma ordem, da mais antiga para a mais recente.
    for (let k = 0; k < own.length * 2; k++) {
      const all = (await words.deal(['mistura'], 2, US)).filler.filter((e) => e.grid === 'ZZZ');
      expect(all).toHaveLength(1);
      seen.push(all[0].clue);
      await words.touch(all, US);
    }
    expect(new Set(seen.slice(0, own.length)).size).toBe(own.length);
    expect(seen.slice(own.length)).toEqual(seen.slice(0, own.length));
    await words.seed(files);
    await rested();
  });

  it('dica já vista cede a vez à inédita mesmo depois do descanso, mas não à de outro tema', async () => {
    const own = (theme: ThemeId, clue: string): Entry => ({
      answer: 'Zzz',
      grid: 'ZZZ',
      clue,
      theme,
      level: 2,
    });
    const pick = async () => {
      const { main, filler } = await words.deal(['dev'], 2, US);
      return [...main, ...filler].find((e) => e.grid === 'ZZZ')!.clue;
    };
    const usedLongAgo = async (clue: string, days: number) => {
      await words.touch([{ grid: 'ZZZ', clue }], US);
      await db.query(
        `update seen_clues set seen_at = now() - $2 * interval '1 day' where clue = $1`,
        [clue, days],
      );
    };
    await words.seed({
      dev: [...files.dev, own('dev', 'Vista'), own('dev', 'Inédita')],
      qa: [...files.qa, own('qa', 'De fora')],
    });
    await usedLongAgo('Vista', 90);
    // O sorteio embaralha as candidatas: com empate, em doze vezes a já vista sairia ao menos uma.
    for (let k = 0; k < 12; k++) expect(await pick()).toBe('Inédita');
    await usedLongAgo('Inédita', 70);
    for (let k = 0; k < 12; k++) expect(await pick()).toBe('Vista');
    await words.seed(files);
    await rested();
  });

  it('até o 60º dia, a dica vista do tema perde para a de fora; depois, só se a de fora combinar melhor com a dificuldade', async () => {
    const own = (theme: ThemeId, clue: string, level: 1 | 2): Entry => ({
      answer: 'Zzz',
      grid: 'ZZZ',
      clue,
      theme,
      level,
    });
    const pick = async () => {
      const { main, filler } = await words.deal(['dev'], 2, US);
      return [...main, ...filler].find((e) => e.grid === 'ZZZ')!.clue;
    };
    const seenAgo = async (clue: string, days: number) => {
      await words.touch([{ grid: 'ZZZ', clue }], US);
      await db.query(
        `update seen_clues set seen_at = now() - make_interval(days => $2) where clue = $1`,
        [clue, days],
      );
    };
    await words.seed({
      dev: [...files.dev, own('dev', 'Do tema', 2)],
      qa: [...files.qa, own('qa', 'De fora', 2)],
    });
    await seenAgo('Do tema', 59);
    expect(await pick()).toBe('De fora');
    await seenAgo('Do tema', 60);
    expect(await pick()).toBe('Do tema');
    // No médio, a de nível 1 vale menos que a de nível 2.
    await words.seed({ dev: [...files.dev, own('dev', 'Do tema', 1)] });
    expect(await pick()).toBe('De fora');
    await rested();
    expect(await pick()).toBe('Do tema');
    await words.seed(files);
  });

  it('depois do descanso, a dica que combina mais com a dificuldade ganha até da inédita e da dica do tema', async () => {
    const own = (theme: Entry['theme'], clue: string, level: Level): Entry => ({
      answer: 'Zzz',
      grid: 'ZZZ',
      clue,
      theme,
      level,
    });
    const pick = async (theme: ThemeId, level: Level) => {
      const { main, filler } = await words.deal([theme], level, US);
      return [...main, ...filler].find((e) => e.grid === 'ZZZ')!.clue;
    };
    const seenAgo = async (clue: string, days: number) => {
      await words.touch([{ grid: 'ZZZ', clue }], US);
      await db.query(
        `update seen_clues set seen_at = now() - make_interval(days => $2) where clue = $1`,
        [clue, days],
      );
    };
    await words.seed({
      curtas: [...files.curtas, own('curtas', 'Fácil e vista', 1), own('curtas', 'Inédita', 2)],
    });
    await seenAgo('Fácil e vista', 90);
    expect(await pick('mistura', 1)).toBe('Fácil e vista');
    await words.seed({
      curtas: files.curtas,
      dev: [...files.dev, own('dev', 'Do tema', 1)],
      qa: [...files.qa, own('qa', 'De fora', 3)],
    });
    await seenAgo('Do tema', 90);
    await seenAgo('De fora', 70);
    expect(await pick('dev', 3)).toBe('De fora');
    await words.seed(files);
    await rested();
  });

  /** Preferência da palavra e a dica escolhida, para quem está na mesa. */
  const drawn = async (grid: string, people: string[]) => {
    const { main, filler } = await words.deal(['mistura'], 2, people);
    const { fit, clue } = [...main, ...filler].find((e) => e.grid === grid)!;
    return { fit, clue };
  };

  it('só descansa o que alguém da mesa viu: a partida de estranhos não gasta as palavras de ninguém', async () => {
    const own: Entry[] = ['Uma', 'Outra'].map((clue) => ({
      answer: 'Zzz',
      grid: 'ZZZ',
      clue,
      theme: 'curtas',
      level: 2,
    }));
    await words.seed({ curtas: [...files.curtas, ...own] });
    const { fit } = await drawn('ZZZ', ['Ana']);
    await words.touch([own[0]], ['estranho']);
    expect((await drawn('ZZZ', ['Ana'])).fit).toBe(fit);
    expect((await drawn('ZZZ', [])).fit).toBe(fit);
    // Basta uma pessoa ter visto: a palavra cansa, e vem a outra dica.
    const mixed = await drawn('ZZZ', ['Ana', 'estranho']);
    expect(mixed.fit).toBeLessThan(fit!);
    expect(mixed.clue).toBe('Outra');
    await words.seed(files);
    await rested();
  });

  it('com várias pessoas, conta quem viu por último', async () => {
    const word = files.arte.find((e) => e.grid.length === 9)!;
    const { fit } = await drawn(word.grid, ['Ana', 'Bia']);
    await words.touch([word], ['Ana', 'Bia']);
    const tired = await drawn(word.grid, ['Bia']);
    await db.query(
      `update seen_clues set seen_at = now() - interval '61 days' where person = 'Ana'`,
    );
    expect((await drawn(word.grid, ['Ana'])).fit).toBe(fit);
    expect((await drawn(word.grid, ['Ana', 'Bia'])).fit).toBeCloseTo(tired.fit!, 2);
    await rested();
  });

  it('o histórico de antes dos códigos vale para todos, até vencer', async () => {
    const word = files.arte.find((e) => e.grid.length === 9)!;
    const { fit } = await drawn(word.grid, ['Ana']);
    const old = (days: number) =>
      db.query(
        'update words set last_used_at = now() - make_interval(days => $2), clue_used_at = now() - make_interval(days => $2) where grid = $1',
        [word.grid, days],
      );
    await old(10);
    expect((await drawn(word.grid, ['Ana'])).fit).toBeLessThan(fit!);
    await old(61);
    expect((await drawn(word.grid, ['Ana'])).fit).toBe(fit);
    await rested();
  });

  it('lista as dicas a rever: as que travaram a mesa ou receberam voto ruim, e só enquanto estão no arquivo', async () => {
    const [stuck, bad, good, gone] = files.arte.filter((e) => e.grid.length >= 8);
    await words.opened(stuck);
    await words.opened(stuck);
    // Quem muda de ideia tem um voto só.
    await words.rate('Ana', bad, ['arte', 'brasil'], 'ruim');
    await words.rate('Ana', bad, ['arte', 'brasil'], 'confusa');
    await words.rate('Bia', bad, ['arte'], 'boa');
    await words.rate('Ana', good, ['arte'], 'boa');
    await words.rate('Ana', { ...gone, clue: 'Já reescrita' }, ['arte'], 'errada');
    expect(await words.toReview()).toEqual([
      { themes: ['arte'], answer: stuck.answer, clue: stuck.clue, opened: 2, votes: {} },
      {
        themes: ['arte'],
        answer: bad.answer,
        clue: bad.clue,
        opened: 0,
        votes: { confusa: 1, boa: 1 },
      },
    ]);
  });

  it('acumula o ranking geral e por tema, reconhecendo a pessoa pelo nome', async () => {
    const p = (name: string, score: number, topics = {}) => ({
      name,
      color: 0,
      avatar: 7,
      score,
      words: 2,
      assists: 1,
      misses: 1,
      topics,
    });
    const base = {
      room: 'MESA',
      themes: ['mistura' as const],
      pages: ['inteira' as const],
      level: 2 as const,
      elapsed: 1234.5,
    };
    await words.record({
      ...base,
      players: [
        p('Ana', 90, {
          qa: { points: 60, words: 1, misses: 0 },
          arte: { points: 30, words: 1, misses: 1 },
        }),
        p('Bia', 40, { qa: { points: 40, words: 2, misses: 1 } }),
      ],
    });
    await words.record({
      ...base,
      players: [
        p('ana', 10, { qa: { points: 10, words: 1, misses: 0 } }),
        p('Bia', 70, { qa: { points: 70, words: 1, misses: 0 } }),
      ],
    });
    await words.record({ ...base, players: [p('Bia', 20)] }); // sozinha não vence ninguém
    expect(await words.ranking()).toMatchObject([
      { name: 'Bia', avatar: 7, points: 130, matches: 3, wins: 1, misses: 3 },
      { name: 'ana', points: 100, matches: 2, wins: 1 },
    ]);
    expect(await words.ranking('qa')).toMatchObject([
      { name: 'Bia', points: 110, words: 3 },
      { name: 'ana', points: 70, words: 2 },
    ]);
    expect(await words.ranking('arte')).toMatchObject([{ name: 'ana', points: 30, misses: 1 }]);
  });
});
