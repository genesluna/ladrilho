/**
 * `pnpm --filter @ladrilho/server repeat [tema] [nível] [rodadas] [horas entre rodadas]`: joga várias
 * rodadas seguidas, como um grupo que volta sempre, e mostra quanto as palavras se repetem.
 */
import { generateSoftly } from '@ladrilho/engine';
import { PAGES, PAGES_DEFAULT, type Level, type ThemeId } from '@ladrilho/shared';
import { PGlite } from '@electric-sql/pglite';
import { migrate, type Db } from '../db/db.ts';
import { readWords } from './files.ts';
import { WordsService } from './words.service.ts';

const [theme = 'mistura', level = '2', rounds = '20', gap = '2'] = process.argv.slice(2);
const db = new PGlite() as unknown as Db;
await migrate(db);
const words = new WordsService(db);
await words.seed(readWords());

/** Quem joga nota a palavra que volta em poucas rodadas. */
const SOON = 5;
const seen = new Map<string, number[]>();
const perRound: number[] = [];
const lately: number[] = [];
const back: string[] = [];
let total = 0;
let slowest = 0;
let failed = 0;
for (let round = 0; round < +rounds; round++) {
  const deal = await words.deal([theme as ThemeId], +level as Level);
  const used = new Map<string, string>();
  for (const kind of PAGES_DEFAULT)
    for (let k = 0; k < PAGES[kind].grids; k++) {
      const fresh = <T extends { grid: string }>(list: T[]) => list.filter((e) => !used.has(e.grid));
      const { w, h } = PAGES[kind];
      const t = performance.now();
      try {
        for (const { entry } of (await generateSoftly({ main: fresh(deal.main), filler: fresh(deal.filler) }, { w, h })).words) used.set(entry.grid, entry.clue);
      } catch {
        failed++;
      }
      slowest = Math.max(slowest, performance.now() - t);
    }
  await words.touch([...used].map(([grid, clue]) => ({ grid, clue })));
  let again = 0;
  let soon = 0;
  for (const grid of used.keys()) {
    const at = seen.get(grid) ?? [];
    if (at.length) again++;
    if (at.length && round - at.at(-1)! <= SOON) {
      soon++;
      back.push(grid);
    }
    seen.set(grid, [...at, round]);
  }
  perRound.push(again / used.size);
  lately.push(soon);
  total += used.size;
  // O relógio anda: o descanso das palavras é contado em dias.
  await db.query(`update words set last_used_at = last_used_at - $1::interval, clue_used_at = clue_used_at - $1::interval`, [`${gap} hours`]);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
console.log(`${theme}, nível ${level}: ${rounds} rodadas a cada ${gap} h, ${Math.round(total / +rounds)} palavras por rodada, grade mais lenta em ${(slowest / 1000).toFixed(1)} s, ${failed} sem fechar`);
console.log(`já vistas, por rodada: ${perRound.map(pct).join(' ')}`);
console.log(`vistas nas ${SOON} rodadas anteriores: ${lately.join(' ')}`);
for (const n of [2, 3, 4, 5, 6]) {
  const list = [...seen].filter(([g]) => (n === 6 ? g.length >= 6 : g.length === n));
  const uses = list.reduce((s, [, at]) => s + at.length, 0);
  const pool = (await db.query<{ n: number }>(`select count(distinct grid)::int as n from words where active and ${n === 6 ? 'length(grid) >= 6' : `length(grid) = ${n}`}`)).rows[0].n;
  console.log(`${n}${n === 6 ? '+' : ''} letras: ${(uses / +rounds).toFixed(1)} por rodada, ${list.length} diferentes de ${pool} no banco, ${list.filter(([, at]) => at.length > 1).length} repetidas`);
}
const sizes = [2, 3, 4, 5].map((n) => `${n}${n === 5 ? '+' : ''} letras ${back.filter((g) => (n === 5 ? g.length >= 5 : g.length === n)).length}`);
console.log(`das que voltaram cedo: ${sizes.join(', ')}`);
const top = [...seen].filter(([, at]) => at.length > 2).sort((a, b) => b[1].length - a[1].length).slice(0, 40);
console.log(`mais repetidas: ${top.map(([g, at]) => `${g}×${at.length}`).join(' ') || 'nenhuma passou de duas vezes'}`);
