#!/usr/bin/env node
// Cobertura do patch: quanto das linhas ACRESCENTADAS desde o merge-base os testes executaram.
//
// Uso:
//   node diff-coverage.mjs --base origin/dev \
//     --lcov apps/server/coverage/lcov.info --lcov apps/web/coverage/lcov.info \
//     --threshold 80 [--source-root apps/server/src] [--exclude 'glob'] \
//     [--markdown-report report.md] [--non-blocking]
//
// Saídas: 0 no mínimo ou acima, 1 abaixo dele, 2 erro da ferramenta, e EXIT_BELOW_NON_BLOCKING
// abaixo dele com --non-blocking, para quem chama distinguir aviso de quebra.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const EXIT_BELOW_NON_BLOCKING = 3;

const toPosix = (p) => p.replace(/\\/g, '/');

// O git põe entre aspas, com escapes octais, os caminhos com acento. Sem decodificar, um arquivo
// acentuado nunca casa com o lcov e some da conta em silêncio.
export function unquoteGitPath(raw) {
  if (raw.length < 2 || raw[0] !== '"' || raw[raw.length - 1] !== '"') return raw;
  const inner = raw.slice(1, -1);
  const bytes = [];
  for (let i = 0; i < inner.length; i++) {
    if (inner[i] !== '\\') {
      bytes.push(inner.charCodeAt(i));
      continue;
    }
    const next = inner[i + 1];
    if (next === 't') {
      bytes.push(9);
      i++;
    } else if (next === 'n') {
      bytes.push(10);
      i++;
    } else if (next === 'r') {
      bytes.push(13);
      i++;
    } else if (next === '"') {
      bytes.push(34);
      i++;
    } else if (next === '\\') {
      bytes.push(92);
      i++;
    } else if (next >= '0' && next <= '7') {
      const octal = /^[0-7]{1,3}/.exec(inner.slice(i + 1))[0];
      bytes.push(parseInt(octal, 8));
      i += octal.length;
    } else {
      bytes.push(inner.charCodeAt(i));
    }
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else {
          re += '.*';
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('\\^$+.()|{}[]'.includes(c)) {
      re += '\\' + c;
    } else {
      re += c;
    }
  }
  return new RegExp('^' + re + '$');
}

export function buildExcludeMatcher(patterns) {
  const compiled = patterns.filter(Boolean).map(globToRegExp);
  return (file) => compiled.some((re) => re.test(file));
}

export function parseArgs(argv) {
  const args = {
    base: '',
    lcov: [],
    threshold: 60,
    repoRoot: process.cwd(),
    markdownReport: '',
    nonBlocking: false,
    exclude: [],
    sourceRoots: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    switch (flag) {
      case '--source-root':
        args.sourceRoots.push(argv[++i]);
        break;
      case '--base':
        args.base = argv[++i];
        break;
      case '--lcov':
        args.lcov.push(argv[++i]);
        break;
      case '--threshold':
        args.threshold = Number(argv[++i]);
        break;
      case '--repo-root':
        args.repoRoot = argv[++i];
        break;
      case '--markdown-report':
        args.markdownReport = argv[++i];
        break;
      case '--non-blocking':
        args.nonBlocking = true;
        break;
      case '--exclude':
        args.exclude.push(argv[++i]);
        break;
      default:
        throw new Error(`Unknown argument: ${flag}`);
    }
  }

  if (!args.base) throw new Error('Missing required --base <ref>');
  if (args.lcov.length === 0) throw new Error('Missing required --lcov <path> (at least one)');
  if (!Number.isFinite(args.threshold) || args.threshold < 0 || args.threshold > 100) {
    throw new Error('--threshold must be a number between 0 and 100');
  }

  return args;
}

// `undefined` se a linha não é um cabeçalho `+++ `; `null` se o arquivo foi apagado.
function parseDiffTarget(line) {
  if (!line.startsWith('+++ ')) return undefined;
  const target = unquoteGitPath(line.slice(4).trim());
  return target === '/dev/null' ? null : toPosix(target.replace(/^b\//, ''));
}

function parseHunkNewStart(line) {
  const match = /\+(\d+)(?:,(\d+))?/.exec(line);
  return match ? Number(match[1]) : 0;
}

function processDiffLine(line, state, added) {
  const target = parseDiffTarget(line);
  if (target !== undefined) {
    state.currentFile = target;
    if (target && !added.has(target)) added.set(target, new Set());
    return;
  }
  if (line.startsWith('--- ')) return;
  if (line.startsWith('@@')) {
    state.newLine = parseHunkNewStart(line);
    return;
  }
  if (state.currentFile === null) return;

  if (line[0] === '+') added.get(state.currentFile).add(state.newLine++);
  else if (line[0] === ' ') state.newLine++;
}

// Do caminho, a partir da raiz, para os números das linhas acrescentadas (lado do arquivo novo).
export function parseUnifiedDiff(diffText) {
  const added = new Map();
  const state = { currentFile: null, newLine: 0 };

  for (const line of diffText.split('\n')) {
    processDiffLine(line, state, added);
  }

  for (const [file, lines] of added) {
    if (lines.size === 0) added.delete(file);
  }
  return added;
}

// O Vitest escreve `SF:` a partir do pacote: tenta o pacote e, se o arquivo não existe, a raiz.
export function normalizeSourcePath(sf, baseDir, repoRoot, fileExists) {
  const exists = fileExists ?? ((p) => existsSync(path.resolve(repoRoot, p)));
  const posixSf = toPosix(sf);

  if (path.isAbsolute(sf)) {
    return toPosix(path.relative(repoRoot, sf));
  }

  const fromBaseDir = toPosix(path.relative(repoRoot, path.resolve(repoRoot, baseDir, posixSf)));
  if (exists(fromBaseDir)) return fromBaseDir;

  const fromRepoRoot = toPosix(path.relative(repoRoot, path.resolve(repoRoot, posixSf)));
  if (exists(fromRepoRoot)) return fromRepoRoot;

  return fromBaseDir;
}

export function parseLcov(lcovText, baseDir, repoRoot, fileExists) {
  const coverage = new Map();
  let current = null;

  for (const raw of lcovText.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('SF:')) {
      const file = normalizeSourcePath(line.slice(3).trim(), baseDir, repoRoot, fileExists);
      current = coverage.get(file) ?? new Map();
      coverage.set(file, current);
    } else if (line.startsWith('DA:') && current) {
      const [rawLine, rawHits] = line.slice(3).split(',');
      const lineNo = Number(rawLine);
      const hits = Number(rawHits);
      if (Number.isFinite(lineNo)) {
        const prev = current.get(lineNo) ?? 0;
        current.set(lineNo, prev + (Number.isFinite(hits) ? hits : 0));
      }
    } else if (line === 'end_of_record') {
      current = null;
    }
  }

  return coverage;
}

export function mergeCoverage(maps) {
  const merged = new Map();
  for (const map of maps) {
    for (const [file, lines] of map) {
      const target = merged.get(file) ?? new Map();
      for (const [lineNo, hits] of lines) {
        target.set(lineNo, (target.get(lineNo) ?? 0) + hits);
      }
      merged.set(file, target);
    }
  }
  return merged;
}

// Linha acrescentada sem registro `DA` não é executável e fica fora da conta.
// Arquivo ausente de todo lcov aparece à parte, em vez de contar como 0%.
export function computeDiffCoverage(addedByFile, coverageByFile) {
  const perFile = [];
  const filesWithoutData = [];
  const filesAbsent = [];
  let covered = 0;
  let total = 0;

  for (const [file, addedLines] of addedByFile) {
    const fileCoverage = coverageByFile.get(file);
    if (!fileCoverage) {
      filesWithoutData.push(file);
      filesAbsent.push(file);
      continue;
    }

    let fileCovered = 0;
    let fileTotal = 0;
    const missing = [];
    for (const lineNo of addedLines) {
      if (!fileCoverage.has(lineNo)) continue;
      fileTotal++;
      if (fileCoverage.get(lineNo) > 0) {
        fileCovered++;
      } else {
        missing.push(lineNo);
      }
    }

    if (fileTotal === 0) {
      filesWithoutData.push(file);
      continue;
    }

    perFile.push({ file, covered: fileCovered, total: fileTotal, missing });
    covered += fileCovered;
    total += fileTotal;
  }

  perFile.sort((a, b) => a.covered / a.total - b.covered / b.total);
  const pct = total === 0 ? 100 : (covered / total) * 100;
  return { covered, total, pct, perFile, filesWithoutData, filesAbsent };
}

// Arquivo só de tipos não tem linha executável: a ausência dele no lcov é esperada.
const isSourceFile = (file) =>
  /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(file) &&
  !/\.(test|spec)\./.test(file) &&
  !/\.d\.ts$/.test(file) &&
  !/\.types\.ts$/.test(file);

function isUnderRoot(file, roots) {
  return roots.some((root) => {
    const r = toPosix(root).replace(/\/$/, '');
    return file === r || file.startsWith(r + '/');
  });
}

export function runDiffCoverage({
  diffText,
  lcovs,
  threshold,
  repoRoot,
  fileExists,
  exclude = [],
  sourceRoots = [],
  blocking = true,
}) {
  const addedByFile = parseUnifiedDiff(diffText);
  const isExcluded = buildExcludeMatcher(exclude);
  const excludedFiles = [];
  const outOfScopeFiles = [];
  for (const file of [...addedByFile.keys()]) {
    if (isExcluded(file)) {
      addedByFile.delete(file);
      excludedFiles.push(file);
    } else if (sourceRoots.length > 0 && !isUnderRoot(file, sourceRoots)) {
      addedByFile.delete(file);
      outOfScopeFiles.push(file);
    }
  }

  const coverageMaps = lcovs.map(({ text, baseDir }) =>
    parseLcov(text, baseDir, repoRoot, fileExists),
  );
  const coverageByFile = mergeCoverage(coverageMaps);
  const result = computeDiffCoverage(addedByFile, coverageByFile);
  result.threshold = threshold;
  result.blocking = blocking;
  result.excludedFiles = excludedFiles;
  result.outOfScopeFiles = outOfScopeFiles;
  result.uncoveredSource = sourceRoots.length > 0 ? result.filesAbsent.filter(isSourceFile) : [];
  result.passed = result.pct >= threshold;
  return result;
}

function headline(result) {
  const pct = result.pct.toFixed(2);
  const counts = `(${result.covered}/${result.total} linhas novas executáveis)`;
  if (result.passed) {
    return `✅ **${pct}%** das linhas novas executadas, mínimo de **${result.threshold}%** ${counts}.`;
  }
  if (result.blocking === false) {
    return (
      `⚠️ **${pct}%** das linhas novas executadas, abaixo do mínimo de **${result.threshold}%** ${counts}. ` +
      'É **só aviso**: a cobertura do patch não impede o merge ' +
      '(`qualitygate.coverage.blocking=false`). Escreva teste só onde ele pegaria um bug de verdade.'
    );
  }
  return `❌ **${pct}%** das linhas novas executadas, abaixo do mínimo de **${result.threshold}%** ${counts}.`;
}

export function renderMarkdown(result) {
  const lines = ['## 🛡️ Cobertura do patch', '', headline(result)];

  const below = result.perFile.filter((f) => f.covered / f.total < result.threshold / 100);
  if (below.length > 0) {
    lines.push(
      '',
      '### Arquivos abaixo do mínimo',
      '',
      '| Arquivo | Executadas | Linhas sem teste |',
      '| --- | --- | --- |',
    );
    for (const f of below) {
      const filePct = ((f.covered / f.total) * 100).toFixed(0);
      const missing = f.missing.slice(0, 15).join(', ') + (f.missing.length > 15 ? ', …' : '');
      lines.push(
        `| \`${f.file}\` | ${f.covered}/${f.total} (${filePct}%) | ${missing || 'nenhuma'} |`,
      );
    }
  }

  const uncoveredSource =
    result.uncoveredSource ?? (result.filesWithoutData ?? []).filter(isSourceFile);
  if (uncoveredSource.length > 0) {
    lines.push(
      '',
      '> [!CAUTION]',
      `> ${uncoveredSource.length} arquivo(s) alterado(s) **sem dados de cobertura**: nenhum teste os carregou, ou o pacote não gerou lcov.`,
      ...uncoveredSource.slice(0, 15).map((f) => `> - \`${f}\``),
    );
  }

  return lines.join('\n');
}

export function exitCodeFor(result) {
  if (result.passed) return 0;
  return result.blocking === false ? EXIT_BELOW_NON_BLOCKING : 1;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(args.repoRoot);

  let diffText;
  try {
    diffText = execFileSync(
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
  } catch (error) {
    console.error(`Não consegui comparar com ${args.base}: ${error.message}`);
    console.error(
      'A base precisa estar baixada, com o histórico completo (fetch-depth: 0).',
    );
    process.exit(2);
  }

  const lcovs = [];
  for (const lcovPath of args.lcov) {
    const absolute = path.resolve(repoRoot, lcovPath);
    if (!existsSync(absolute)) {
      console.error(`lcov não encontrado: ${lcovPath}`);
      process.exit(2);
    }
    // <pacote>/coverage/lcov.info: os caminhos SF partem de <pacote>.
    const baseDir = path.dirname(path.dirname(lcovPath));
    lcovs.push({ text: readFileSync(absolute, 'utf8'), baseDir });
  }

  const result = runDiffCoverage({
    diffText,
    lcovs,
    threshold: args.threshold,
    repoRoot,
    exclude: args.exclude,
    sourceRoots: args.sourceRoots,
    blocking: !args.nonBlocking,
  });

  const markdown = renderMarkdown(result);
  console.log(markdown);

  if (args.markdownReport) {
    writeFileSync(path.resolve(repoRoot, args.markdownReport), markdown + '\n');
  }

  process.exit(exitCodeFor(result));
}

if (process.argv[1]?.endsWith('diff-coverage.mjs')) {
  main();
}
