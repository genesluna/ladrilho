import { generateSoftly } from '@ladrilho/engine';
import type { ThemeId } from '@ladrilho/shared';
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

describe('palavras no Postgres', () => {
  it('carga repetida não duplica e respeita edição manual', async () => {
    const total = Object.values(files).flat().length;
    await db.query(`update words set clue = 'editada', origin = 'manual' where theme = 'dev' and grid = 'CACHE'`);
    expect(await words.seed(files)).toBe(total);
    const { rows } = await db.query(`select clue from words where theme = 'dev' and grid = 'CACHE'`);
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
    const craft = mix.main.filter((e) => ['dev', 'qa', 'design', 'gestao'].includes(e.theme)).length;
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
    for (const level of [1, 3] as const) {
      const first = new Map<string, Entry>();
      for (const e of (await words.deal(['dev'], level)).filler as Entry[]) if (!first.has(e.grid)) first.set(e.grid, e);
      const best = (e: Entry) => Object.values(files).flat().filter((x) => x.grid === e.grid && x.theme !== 'dev').map((x) => x.level);
      for (const e of [...first.values()].slice(0, 300)) expect(e.level).toBe(level === 1 ? Math.min(...best(e)) : Math.max(...best(e)));
    }
  });

  it('continua montando grades depois de muitas partidas', async () => {
    // Já aconteceu: as curtas iam para o fim da fila e, da segunda partida em diante, nada fechava.
    await words.touch(Object.values(files).flat().map((e) => e.grid));
    for (const themes of [['mistura'], ['dev'], ['arte', 'natureza']] as ThemeId[][])
      expect((await generateSoftly(await words.deal(themes), { w: 11, h: 15 })).words.length).toBeGreaterThan(40);
    await db.query('update words set last_used_at = null');
  });

  it('palavra longa descansa depois de sair, e curta não', async () => {
    const by = (n: number) => files.arte.find((e) => e.grid.length === n)!.grid;
    await words.touch([by(4), by(9)]);
    const grids = new Set((await words.deal(['arte'])).main.map((e) => e.grid));
    expect([grids.has(by(4)), grids.has(by(9))]).toEqual([true, false]);
    await db.query('update words set last_used_at = null');
  });

  it('acumula o ranking geral e por tema, reconhecendo a pessoa pelo nome', async () => {
    const p = (name: string, score: number, topics = {}) => ({ name, color: 0, avatar: 7, score, words: 2, assists: 1, misses: 1, topics });
    const base = { room: 'MESA', themes: ['mistura' as const], pages: ['inteira' as const], level: 2 as const, elapsed: 1234.5 };
    await words.record({ ...base, players: [p('Ana', 90, { qa: { points: 60, words: 1, misses: 0 }, arte: { points: 30, words: 1, misses: 1 } }), p('Bia', 40, { qa: { points: 40, words: 2, misses: 1 } })] });
    await words.record({ ...base, players: [p('ana', 10, { qa: { points: 10, words: 1, misses: 0 } }), p('Bia', 70, { qa: { points: 70, words: 1, misses: 0 } })] });
    await words.record({ ...base, players: [p('Bia', 20)] }); // sozinha não vence ninguém
    expect(await words.ranking()).toMatchObject([
      { name: 'Bia', avatar: 7, points: 130, matches: 3, wins: 1, misses: 3 },
      { name: 'ana', points: 100, matches: 2, wins: 1 },
    ]);
    expect(await words.ranking('qa')).toMatchObject([{ name: 'Bia', points: 110, words: 3 }, { name: 'ana', points: 70, words: 2 }]);
    expect(await words.ranking('arte')).toMatchObject([{ name: 'ana', points: 30, misses: 1 }]);
  });
});
