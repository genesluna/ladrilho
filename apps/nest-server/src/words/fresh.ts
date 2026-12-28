/** `pnpm --filter @ladrilho/nest-server words:new [ref]` confere só as dicas que não estavam em `ref` (padrão: origin/dev). */
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reading, type Finding } from './check.ts';
import { echo } from './echo.ts';
import { entries, readWords, type Source } from './files.ts';

/** Mais folgado que o do lote: aqui não há candidata de sobra para pôr no lugar. */
export const SHARED = 2;

const pair = (e: Source) => `${e.grid}|${reading(e.clue)}`;

/** O que `list` tem a mais que `other`, contando as cópias: o mesmo par em dois temas são duas entradas. */
function extra(list: Source[], other: Source[]): Source[] {
  const left = new Map<string, number>();
  for (const e of other) left.set(pair(e), (left.get(pair(e)) ?? 0) + 1);
  return list.filter((e) => {
    const n = left.get(pair(e)) ?? 0;
    left.set(pair(e), n - 1);
    return n <= 0;
  });
}

/** Dicas que não estavam em `before` e repetem outra da mesma resposta, ou a ideia dela, em qualquer tema. */
export function echoes(before: Source[], now: Source[]): Finding[] {
  const home = new Set(before.map((e) => `${e.theme}|${pair(e)}`));
  const stayed = (e: Source) => home.has(`${e.theme}|${pair(e)}`);
  // Quem ficou no lugar vem antes: numa cópia, a que sobra é a do outro tema.
  const added = extra([...now.filter(stayed), ...now.filter((e) => !stayed(e))], before);
  const gone = extra(before, now);
  return added.flatMap((e) => {
    const others = now.filter((o) => o !== e && o.grid === e.grid);
    const twin = others.find((o) => pair(o) === pair(e));
    if (twin) return [{ entries: [e], what: `já está em ${twin.theme}.txt` }];
    const alike = others.map((o) => o.clue).filter((clue) => echo(e.clue, [clue], SHARED));
    if (!alike.length) return [];
    // Retoque: a versão que saiu já tinha as mesmas semelhanças. Cada uma que saiu perdoa uma só.
    const old = gone.findIndex(
      (g) => g.grid === e.grid && alike.every((clue) => echo(g.clue, [clue], SHARED)),
    );
    if (old >= 0) gone.splice(old, 1);
    return old >= 0 ? [] : [{ entries: [e], what: `parecida com "${alike[0]}"` }];
  });
}

/** O banco como estava quando a branch saiu de `ref`. */
function wordsAt(ref: string): Source[] {
  const cwd = fileURLToPath(new URL('.', import.meta.url));
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  const base = git('merge-base', ref, 'HEAD').trim();
  // A pasta já se chamou `apps/server`, e a base pode ser de antes da mudança.
  const files = ['apps/nest-server/words/', 'apps/server/words/']
    .map((dir) => git('ls-tree', '--name-only', '--full-tree', base, dir).split('\n'))
    .map((list) => list.filter((f) => f.endsWith('.txt')))
    .find((list) => list.length);
  if (!files) throw new Error(`Não achei o banco de palavras em ${ref}`);
  return files.flatMap((f) => entries(basename(f, '.txt'), git('show', `${base}:${f}`)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = echoes(wordsAt(process.argv[2] ?? 'origin/dev'), Object.values(readWords()).flat());
  for (const {
    entries: [e],
    what,
  } of found)
    console.log(`! ${e.theme}.txt:${e.line}  ${e.answer} | ${e.clue}\n    ${what}`);
  console.log(`${found.length} dicas novas repetem a ideia de outra`);
  process.exitCode = found.length ? 1 : 0;
}
