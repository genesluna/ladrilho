#!/usr/bin/env node
// Duplicação do PR: o jscpd varre as pastas inteiras (o gêmeo de um clone costuma estar em código que
// não mudou), e daqui só saem os clones com um trecho em linhas que o PR acrescentou.
// Uso: node jscpd-diff.mjs --report jscpd-report.json --base origin/dev --root apps/nest-server/src
//        [--markdown-report report-jscpd.md] [--repo dono/nome --sha <sha>]

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { parseUnifiedDiff } from './diff-coverage.mjs';
import { rangeLink } from './gh-link.mjs';

const toPosix = (p) => p.replace(/\\/g, '/');

// Linhas, a partir de 1, com algum caractere fora de comentário. O jscpd pula os comentários, e o
// intervalo de um clone costuma cobrir blocos deles que não casaram nada.
// Na dúvida, a linha conta como código, em vez de abrir um comentário que não existe.
export function codeLines(source) {
  const lines = String(source ?? '').split('\n');
  const result = new Set();
  let inBlock = false;
  let stringQuote = '';
  let escaped = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let hasCode = false;

    for (let c = 0; c < line.length; c++) {
      if (inBlock) {
        if (line.startsWith('*/', c)) {
          c += 1;
          inBlock = false;
        }
        continue;
      }

      if (stringQuote) {
        hasCode = true;

        if (escaped) {
          escaped = false;
          continue;
        }

        if (line[c] === '\\') {
          escaped = true;
          continue;
        }

        if (line[c] === stringQuote) {
          stringQuote = '';
        }
        continue;
      }

      if (line.startsWith('//', c)) break;
      if (line.startsWith('/*', c)) {
        inBlock = true;
        c += 1;
        continue;
      }
      if (line[c] === "'" || line[c] === '"' || line[c] === '`') {
        stringQuote = line[c];
        hasCode = true;
        escaped = false;
        continue;
      }
      if (!/\s/.test(line[c])) hasCode = true;
    }

    if (stringQuote !== '`') {
      stringQuote = '';
      escaped = false;
    }

    if (hasCode) result.add(i + 1);
  }
  return result;
}

// Com `codeLineSet`, linha em branco ou só de comentário não conta: mexer num comentário não duplica.
export function rangeHasAddedLine(addedLines, start, end, codeLineSet) {
  if (!addedLines || !Number.isFinite(start) || !Number.isFinite(end)) return false;
  for (let line = start; line <= end; line++) {
    if (!addedLines.has(line)) continue;
    if (!codeLineSet || codeLineSet.has(line)) return true;
  }
  return false;
}

export function parseArgs(argv) {
  const args = {
    report: '',
    base: '',
    roots: [],
    repoRoot: process.cwd(),
    markdownReport: '',
    repo: '',
    sha: '',
  };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--report':
        args.report = argv[++i];
        break;
      case '--base':
        args.base = argv[++i];
        break;
      case '--root':
        args.roots.push(argv[++i]);
        break;
      case '--repo-root':
        args.repoRoot = argv[++i];
        break;
      case '--markdown-report':
        args.markdownReport = argv[++i];
        break;
      case '--repo':
        args.repo = argv[++i];
        break;
      case '--sha':
        args.sha = argv[++i];
        break;
      default:
        throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (!args.report) throw new Error('Missing required --report <path>');
  if (!args.base) throw new Error('Missing required --base <ref>');
  return args;
}

export function normalizeClonePath(raw, repoRoot, roots, fileExists) {
  // No Windows, o jscpd devolve caminhos com o prefixo longo (\\?\C:\...).
  const name = raw.replace(/^\\\\\?\\/, '');
  const exists = fileExists ?? ((p) => existsSync(path.resolve(repoRoot, p)));
  if (path.isAbsolute(name)) {
    return toPosix(path.relative(repoRoot, name));
  }
  const posixName = toPosix(name);
  for (const root of roots) {
    const candidate = toPosix(path.relative(repoRoot, path.resolve(repoRoot, root, posixName)));
    if (exists(candidate)) return candidate;
  }
  const asRepoRel = toPosix(path.relative(repoRoot, path.resolve(repoRoot, posixName)));
  if (exists(asRepoRel)) return asRepoRel;
  return roots.length > 0
    ? toPosix(path.relative(repoRoot, path.resolve(repoRoot, roots[0], posixName)))
    : asRepoRel;
}

// Um clone só interessa se um dos trechos cobre código que o PR acrescentou. Mexer em outra parte do
// arquivo, ou num comentário dentro do clone, não pode trazer de volta um que a base já tinha.
export function filterRelevantClones(
  duplicates,
  addedByFile,
  repoRoot,
  roots,
  fileExists,
  readFile,
) {
  const read = readFile ?? ((file) => readFileSync(path.resolve(repoRoot, file), 'utf8'));
  const cache = new Map();

  // `undefined` é arquivo ilegível: vale o intervalo de linhas, em vez de perder o achado.
  const codeLinesFor = (file) => {
    if (!cache.has(file)) {
      let set;
      try {
        set = codeLines(read(file));
      } catch {
        set = undefined;
      }
      cache.set(file, set);
    }
    return cache.get(file);
  };

  // Primeiro o teste barato, pelo intervalo; só os candidatos pagam a leitura do arquivo.
  const isRelevantSide = (file, fragment) => {
    const added = addedByFile.get(file);
    if (!rangeHasAddedLine(added, fragment?.start, fragment?.end)) return false;
    return rangeHasAddedLine(added, fragment?.start, fragment?.end, codeLinesFor(file));
  };

  const relevant = [];
  for (const clone of duplicates) {
    const first = normalizeClonePath(clone.firstFile?.name ?? '', repoRoot, roots, fileExists);
    const second = normalizeClonePath(clone.secondFile?.name ?? '', repoRoot, roots, fileExists);
    const firstHit = isRelevantSide(first, clone.firstFile);
    const secondHit = isRelevantSide(second, clone.secondFile);
    if (firstHit || secondHit) {
      relevant.push({
        lines: clone.lines,
        tokens: clone.tokens,
        first: { file: first, start: clone.firstFile?.start, end: clone.firstFile?.end },
        second: { file: second, start: clone.secondFile?.start, end: clone.secondFile?.end },
        changedSide: firstHit ? first : second,
      });
    }
  }
  relevant.sort((a, b) => b.lines - a.lines);
  return relevant;
}

export function renderMarkdown(relevant, globalPct, { repo = '', sha = '' } = {}) {
  const passed = relevant.length === 0;
  const icon = passed ? '✅' : '❌';
  const pct = typeof globalPct === 'number' ? globalPct.toFixed(2) : 'n/a';
  const lines = [
    '## 🧬 Duplicação',
    '',
    `${icon} ${
      passed
        ? 'Este PR não acrescentou duplicação.'
        : `${relevant.length} trecho(s) repetido(s) em linhas deste PR. Clique num lugar para ir às linhas.`
    }`,
    '',
    `<sub>Duplicação no repositório inteiro: ${pct}% (só informação).</sub>`,
  ];

  if (!passed) {
    lines.push('', '| Um lado | Outro lado | Linhas |', '| --- | --- | --- |');
    for (const c of relevant) {
      const a = rangeLink(repo, sha, c.first.file, c.first.start, c.first.end);
      const b = rangeLink(repo, sha, c.second.file, c.second.start, c.second.end);
      lines.push(`| ${a} | ${b} | ${c.lines} |`);
    }
  }
  return lines.join('\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(args.repoRoot);

  const reportPath = path.resolve(repoRoot, args.report);
  if (!existsSync(reportPath)) {
    console.error(`relatório do jscpd não encontrado: ${args.report}`);
    process.exit(2);
  }
  let report;
  try {
    report = JSON.parse(readFileSync(reportPath, 'utf8'));
  } catch (error) {
    console.error(`o relatório do jscpd não é um JSON válido: ${error.message}`);
    process.exit(2);
  }
  const duplicates = report.duplicates ?? [];
  const globalPct = report.statistics?.total?.percentage;

  let addedByFile;
  try {
    const diffText = execFileSync(
      'git',
      [
        '-c',
        'core.quotePath=false',
        'diff',
        '--unified=0',
        '--no-color',
        '--diff-filter=d',
        `${args.base}...HEAD`,
      ],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
    );
    addedByFile = parseUnifiedDiff(diffText);
  } catch (error) {
    console.error(`Não consegui comparar com ${args.base}: ${error.message}`);
    process.exit(2);
  }

  const relevant = filterRelevantClones(duplicates, addedByFile, repoRoot, args.roots);
  const markdown = renderMarkdown(relevant, globalPct, { repo: args.repo, sha: args.sha });
  console.log(markdown);
  if (args.markdownReport) {
    writeFileSync(path.resolve(repoRoot, args.markdownReport), markdown + '\n');
  }

  process.exit(relevant.length === 0 ? 0 : 1);
}

if (process.argv[1]?.endsWith('jscpd-diff.mjs')) {
  main();
}
