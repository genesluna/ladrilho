// Extrai o banco de palavras como estava quando a branch saiu da base, para o `words new` saber quais dicas são novas.
// O cargo roda num contêiner sem git; por isso esta parte fica aqui.
// Uso: node scripts/words-base.mjs [ref, por padrão origin/dev, ou a da variável BASE]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** A pasta já teve outros nomes, e a base pode ser de antes da mudança. */
const DIRS = ['words/', 'apps/nest-server/words/', 'apps/server/words/'];

/** O texto de cada `<tema>.txt` no ponto em que a branch saiu de `ref`. */
export function wordsAt(ref, cwd = ROOT) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 });
  const base = git('merge-base', ref, 'HEAD').trim();
  const files = DIRS.map((dir) =>
    git('ls-tree', '--name-only', '--full-tree', base, dir)
      .split('\n')
      .filter((f) => f.endsWith('.txt')),
  ).find((list) => list.length);
  if (!files) throw new Error(`Não achei o banco de palavras em ${ref}`);
  return new Map(files.map((f) => [basename(f), git('show', `${base}:${f}`)]));
}

if (process.argv[1]?.endsWith('words-base.mjs')) {
  const out = join(ROOT, '.data/words-base');
  const words = wordsAt(process.argv[2] ?? process.env.BASE ?? 'origin/dev');
  // Um tema que sobrasse da vez anterior faria uma dica nova parecer antiga.
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const [file, text] of words) writeFileSync(join(out, file), text);
}
