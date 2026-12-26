import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Entry as Candidate } from '@ladrilho/engine';
import { LEVEL_DEFAULT, plain, type Level } from '@ladrilho/shared';

export interface Entry extends Candidate {
  level: Level;
}

const here = dirname(fileURLToPath(import.meta.url));
// `src/words/` em desenvolvimento, `dist/` depois de compilado.
const DIR = process.env.WORDS_DIR ?? [resolve(here, '../../words'), resolve(here, '../words')].find((d) => existsSync(d))!;

/** Lê `words/<tema>.txt`: uma `Resposta|Dica|nível` por linha; `#` inicia comentário. Sem nível, é médio. */
export function readWords(): Record<string, Entry[]> {
  const out: Record<string, Entry[]> = {};
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort()) {
    const theme = basename(file, '.txt');
    out[theme] = readFileSync(join(DIR, file), 'utf8')
      .split(/\r?\n/)
      .filter((line) => line.trim() && !line.startsWith('#'))
      .map((line) => {
        const [, answer, clue, level] = /^([^|]+)\|([^|]+?)(?:\|([123]))?\s*$/.exec(line) ?? [];
        if (!clue) throw new Error(`${file}: linha fora do formato: "${line}"`);
        return { answer: answer.trim(), grid: plain(answer), clue: clue.trim(), theme, level: level ? (+level as Level) : LEVEL_DEFAULT };
      });
  }
  return out;
}
