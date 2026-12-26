import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Entry } from '@ladrilho/engine';
import { plain } from '@ladrilho/shared';

export type { Entry };

const here = dirname(fileURLToPath(import.meta.url));
// `src/words/` em desenvolvimento, `dist/` depois de compilado.
const DIR = process.env.WORDS_DIR ?? [resolve(here, '../../words'), resolve(here, '../words')].find((d) => existsSync(d))!;

/** Lê `words/<tema>.txt`: uma `Resposta|Dica` por linha; `#` inicia comentário. */
export function readWords(): Record<string, Entry[]> {
  const out: Record<string, Entry[]> = {};
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort()) {
    const theme = basename(file, '.txt');
    out[theme] = readFileSync(join(DIR, file), 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.startsWith('#'))
      .map((line) => {
        const cut = line.indexOf('|');
        if (cut < 1) throw new Error(`${file}: linha sem dica: "${line}"`);
        const answer = line.slice(0, cut).trim();
        return { answer, grid: plain(answer), clue: line.slice(cut + 1).trim(), theme };
      });
  }
  return out;
}
