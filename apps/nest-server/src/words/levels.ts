/** `pnpm --filter @ladrilho/nest-server levels [tema…]`: o que cada nível de partida põe na grade, e em quanto tempo. */
import { generateSoftly } from '@ladrilho/engine';
import { LEVELS } from '@ladrilho/shared';
import { PGlite } from '@electric-sql/pglite';
import { migrate, type Db } from '../db/db.ts';
import { asThemes } from './args.ts';
import { readWords, type Entry } from './files.ts';
import { WordsService } from './words.service.ts';

const RUNS = 3;
const asked = process.argv.length > 2 ? process.argv.slice(2) : ['mistura'];
// Cada tema é uma mesa à parte.
const tables = asked.map((id) => asThemes([id]));
const db = new PGlite() as unknown as Db;
await migrate(db);
const words = new WordsService(db);
await words.seed(readWords());
for (const [theme] of tables)
  for (const { id, name } of LEVELS) {
    const count = { 1: 0, 2: 0, 3: 0 };
    let own = 0;
    let failed = 0;
    let slowest = 0;
    for (let k = 0; k < RUNS; k++) {
      const deal = await words.deal([theme], id);
      const main = new Set(deal.main);
      const t = performance.now();
      try {
        for (const { entry } of (await generateSoftly(deal, { w: 11, h: 15 })).words) {
          count[(entry as Entry).level]++;
          if (main.has(entry)) own++;
        }
      } catch {
        failed++;
      }
      slowest = Math.max(slowest, performance.now() - t);
    }
    const all = count[1] + count[2] + count[3] || 1;
    const part = (n: number) => `${Math.round((n / all) * 100)}%`.padStart(4);
    console.log(
      `${theme.padEnd(11)} ${name.padEnd(8)} leves ${part(count[1])}  médias ${part(count[2])}  difíceis ${part(count[3])}  do tema ${part(own)}  falhas ${failed}/${RUNS}  até ${(slowest / 1000).toFixed(1)} s`,
    );
  }
