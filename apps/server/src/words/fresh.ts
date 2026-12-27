/** `pnpm --filter @ladrilho/server words:new [ref]` confere só as dicas que não estavam em `ref` (padrão: origin/dev). */
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reading, type Finding } from './check.ts';
import { echo } from './echo.ts';
import { entries, readWords, type Source } from './files.ts';

/** Mais folgado que o do lote: aqui não há candidata de sobra para pôr no lugar. */
export const SHARED = 2;

const pair = (e: Source) => `${e.grid}|${reading(e.clue)}`;

/** Dicas que não estavam em `before` e repetem a ideia de outra da mesma resposta, em qualquer tema. */
export function echoes(before: Source[], now: Source[]): Finding[] {
  const known = new Set(before.map(pair));
  return now.filter((e) => !known.has(pair(e))).flatMap((e) => {
    const others = now.filter((o) => o.grid === e.grid && pair(o) !== pair(e)).map((o) => o.clue);
    const same = echo(e.clue, others, SHARED);
    return same ? [{ entries: [e], what: `parecida com "${same}"` }] : [];
  });
}

/** O banco como estava quando a branch saiu de `ref`. */
function wordsAt(ref: string): Source[] {
  const cwd = fileURLToPath(new URL('../../words', import.meta.url));
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  const base = git('merge-base', ref, 'HEAD').trim();
  const files = git('ls-tree', '--name-only', base, './').split('\n').filter((f) => f.endsWith('.txt'));
  return files.flatMap((f) => entries(basename(f, '.txt'), git('show', `${base}:./${f}`)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = echoes(wordsAt(process.argv[2] ?? 'origin/dev'), Object.values(readWords()).flat());
  for (const { entries: [e], what } of found) console.log(`! ${e.theme}.txt:${e.line}  ${e.answer} | ${e.clue}\n    ${what}`);
  console.log(`${found.length} dicas novas repetem a ideia de outra`);
  process.exitCode = found.length ? 1 : 0;
}
