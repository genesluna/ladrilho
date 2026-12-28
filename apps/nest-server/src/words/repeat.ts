/**
 * `pnpm --filter @ladrilho/nest-server repeat [temas] [nível] [rodadas] [horas entre rodadas]`: joga várias
 * rodadas seguidas, como um grupo que volta sempre, e mostra quanto as palavras se repetem.
 *
 * Os temas vão juntos, como `dev+qa+gestao`: a mesa escolhe quantos quiser, ou a Mistura.
 *
 * O intervalo muda tudo, porque o descanso é contado em dias: compare 2 (várias numa noite), 72 e 168 (uma por semana).
 */
import { generateSoftly } from '@ladrilho/engine';
import { PAGES, PAGES_DEFAULT, type Level } from '@ladrilho/shared';
import { PGlite } from '@electric-sql/pglite';
import { migrate, type Db } from '../db/db.ts';
import { asThemes } from './args.ts';
import { readWords } from './files.ts';
import { returns, spread, type Use } from './returns.ts';
import { WordsService } from './words.service.ts';

const [theme = 'mistura', level = '2', rounds = '20', gap = '2'] = process.argv.slice(2);
const themes = asThemes(theme.split('+'));
const db = new PGlite() as unknown as Db;
await migrate(db);
const words = new WordsService(db);
await words.seed(readWords());

/** O grupo que volta sempre: basta uma pessoa. */
const GROUP = ['grupo'];
/** Quem joga nota a palavra que volta em poucas rodadas. */
const SOON = 5;
/** Tetos das faixas de intervalo, em rodadas. */
const GAPS = [SOON, 10, 20];
const history: Use[][] = [];
/** Parte das palavras de cada rodada que é do tema pedido: o rodízio também a gasta. */
const themed: number[] = [];
let slowest = 0;
let failed = 0;
for (let round = 0; round < +rounds; round++) {
  const deal = await words.deal(themes, +level as Level, GROUP);
  const used = new Map<string, string>();
  for (const kind of PAGES_DEFAULT)
    for (let k = 0; k < PAGES[kind].grids; k++) {
      const fresh = <T extends { grid: string }>(list: T[]) =>
        list.filter((e) => !used.has(e.grid));
      const { w, h } = PAGES[kind];
      const t = performance.now();
      try {
        for (const { entry } of (
          await generateSoftly({ main: fresh(deal.main), filler: fresh(deal.filler) }, { w, h })
        ).words)
          used.set(entry.grid, entry.clue);
      } catch {
        failed++;
      }
      slowest = Math.max(slowest, performance.now() - t);
    }
  const uses = [...used].map(([grid, clue]) => ({ grid, clue }));
  await words.touch(uses, GROUP);
  const main = new Set(deal.main.map((e) => e.grid));
  history.push(uses);
  themed.push(uses.filter((u) => main.has(u.grid)).length / Math.max(1, uses.length));
  // O relógio anda: o descanso das palavras é contado em dias.
  await db.query(`update seen_clues set seen_at = seen_at - $1::interval`, [`${gap} hours`]);
}

const seen = new Map<string, Use[]>();
for (const u of history.flat()) seen.set(u.grid, [...(seen.get(u.grid) ?? []), u]);
const back = returns(history, SOON);
const soon = back.filter((b) => b.soon);
const same = soon.filter((b) => b.sameClue).length;
const total = history.flat().length;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const of = (n: number, all: number) => `${n} de ${all} (${pct(n / Math.max(1, all))})`;
const inRound = (list: typeof back, k: number) => list.filter((b) => b.round === k).length;
const letters = (n: number, last: number) => (n === last ? `${n}+ letras` : `${n} letras`);
const often = ([grid, at]: [string, Use[]]) =>
  `${grid}×${at.length}, ${new Set(at.map((u) => u.clue)).size} dicas`;
const longer = (n: number) => (n === 6 ? 'length(grid) >= 6' : `length(grid) = ${n}`);
console.log(
  `${theme}, nível ${level}: ${rounds} rodadas a cada ${gap} h, ${Math.round(total / +rounds)} palavras por rodada, grade mais lenta em ${(slowest / 1000).toFixed(1)} s, ${failed} sem fechar`,
);
console.log(
  `${theme === 'mistura' ? 'preferidas da Mistura' : 'do tema'}, por rodada: ${themed.map(pct).join(' ')}`,
);
console.log(
  `já vistas, por rodada: ${history.map((uses, k) => pct(inRound(back, k) / Math.max(1, uses.length))).join(' ')}`,
);
console.log(
  `vistas nas ${SOON} rodadas anteriores: ${history.map((_, k) => inRound(soon, k)).join(' ')}`,
);
for (const n of [2, 3, 4, 5, 6]) {
  const list = [...seen].filter(([g]) => (n === 6 ? g.length >= 6 : g.length === n));
  const uses = list.reduce((s, [, at]) => s + at.length, 0);
  const pool = (
    await db.query<{ n: number }>(
      `select count(distinct grid)::int as n from words where active and ${longer(n)}`,
    )
  ).rows[0].n;
  const top = list
    .filter(([, at]) => at.length > 2)
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 10);
  console.log(
    `${letters(n, 6)}: ${(uses / +rounds).toFixed(1)} por rodada, ${list.length} diferentes de ${pool} no banco, ${list.filter(([, at]) => at.length > 1).length} repetidas`,
  );
  if (top.length) console.log(`  mais repetidas: ${top.map(often).join('; ')}`);
}
console.log(`voltaram em até ${SOON} rodadas: ${of(soon.length, total)} palavras`);
console.log(
  `  com dica já vista nessas rodadas: ${of(same, soon.length)}; com outra: ${of(soon.length - same, soon.length)}`,
);
const bySize = [2, 3, 4, 5].map(
  (n) => `${letters(n, 5)} ${soon.filter((b) => Math.min(b.grid.length, 5) === n).length}`,
);
console.log(`  por tamanho: ${bySize.join(', ')}`);
console.log(`já vistas desde o começo: ${of(back.length, total)} palavras`);
console.log(
  `  com dica já vista em qualquer época: ${of(back.filter((b) => b.oldClue).length, back.length)}`,
);
const gaps = back.map((b) => b.gap);
const band = (k: number) =>
  k === GAPS.length ? `mais de ${GAPS.at(-1)}` : `${(GAPS[k - 1] ?? 0) + 1} a ${GAPS[k]}`;
const bands = spread(gaps, GAPS).map((n, k) => `${band(k)}: ${n}`);
const mean = gaps.reduce((s, g) => s + g, 0) / Math.max(1, gaps.length);
console.log(`  rodadas até voltar: ${mean.toFixed(1)} em média (${bands.join(', ')})`);
