import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { migrate, type Db } from '../src/db/db.ts';
import { readWords } from '../src/words/files.ts';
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
    const dealt = await words.deal('dev');
    expect(dealt.main.every((e) => e.theme === 'dev')).toBe(true);
    expect(dealt.filler.some((e) => e.theme === 'dev')).toBe(false);
    const mix = await words.deal('mistura');
    const craft = mix.main.filter((e) => ['dev', 'qa', 'design', 'gestao'].includes(e.theme)).length;
    expect(craft / mix.main.length).toBeCloseTo(1 / 3, 1);
  });

  it('palavra recém-usada vai para o fim da fila', async () => {
    const used = files.arte.slice(0, 5).map((e) => e.grid);
    await words.touch(used);
    const { rows } = await db.query<{ grid: string }>(
      `select grid from words where theme = 'arte' order by last_used_at nulls first, random()`,
    );
    expect(new Set(rows.slice(-5).map((r) => r.grid))).toEqual(new Set(used));
  });

  it('acumula o ranking geral e por tema, reconhecendo a pessoa pelo nome', async () => {
    const p = (name: string, score: number, topics = {}) => ({ name, color: 0, score, words: 2, assists: 1, misses: 1, topics });
    const base = { room: 'MESA', theme: 'mistura', size: 'curta', elapsed: 1234.5 } as const;
    await words.record({ ...base, players: [p('Ana', 90, { qa: { points: 60, words: 1, misses: 0 }, arte: { points: 30, words: 1, misses: 1 } }), p('Bia', 40, { qa: { points: 40, words: 2, misses: 1 } })] });
    await words.record({ ...base, players: [p('ana', 10, { qa: { points: 10, words: 1, misses: 0 } }), p('Bia', 70, { qa: { points: 70, words: 1, misses: 0 } })] });
    await words.record({ ...base, players: [p('Bia', 20)] }); // sozinha não vence ninguém
    expect(await words.ranking()).toMatchObject([
      { name: 'Bia', points: 130, matches: 3, wins: 1, misses: 3 },
      { name: 'ana', points: 100, matches: 2, wins: 1 },
    ]);
    expect(await words.ranking('qa')).toMatchObject([{ name: 'Bia', points: 110, words: 3 }, { name: 'ana', points: 70, words: 2 }]);
    expect(await words.ranking('arte')).toMatchObject([{ name: 'ana', points: 30, misses: 1 }]);
  });
});
