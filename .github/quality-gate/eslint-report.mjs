#!/usr/bin/env node
// Do rdjson do eslint para a tabela de smells e, com --github-annotations, para linhas `::error`.
// Com --base-in, só ficam os achados que a base não tinha. Sai com 1 quando sobra algum.
// Uso: node eslint-report.mjs --in eslint-raw.rdjson --repo-root . --markdown-out report-sonar.md
//        [--base-in base.rdjson --base-root pasta-com-os-arquivos-da-base]

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { fileLink } from './gh-link.mjs';

const toPosix = (p) => p.replace(/\\/g, '/');

export function parseArgs(argv) {
  const args = {
    in: '',
    repoRoot: process.cwd(),
    baseIn: '',
    baseRoot: '',
    markdownOut: '',
    repo: '',
    sha: '',
    annotate: false,
  };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--in':
        args.in = argv[++i];
        break;
      case '--repo-root':
        args.repoRoot = argv[++i];
        break;
      case '--base-in':
        args.baseIn = argv[++i];
        break;
      case '--base-root':
        args.baseRoot = argv[++i];
        break;
      case '--markdown-out':
        args.markdownOut = argv[++i];
        break;
      case '--repo':
        args.repo = argv[++i];
        break;
      case '--sha':
        args.sha = argv[++i];
        break;
      case '--github-annotations':
        args.annotate = true;
        break;
      default:
        throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  if (!args.in) throw new Error('Missing required --in <rdjson>');
  return args;
}

export function relativizeDiagnostics(rdjson, repoRoot) {
  const diagnostics = (rdjson.diagnostics ?? []).map((d) => {
    const p = d.location?.path;
    if (!p) return d;
    const rel = toPosix(path.relative(repoRoot, path.resolve(repoRoot, p)));
    return { ...d, location: { ...d.location, path: rel } };
  });
  return { ...rdjson, diagnostics };
}

const complexityOf = (message) => Number(/Complexity from (\d+)/.exec(message ?? '')?.[1] ?? 0);

// O número da linha muda a cada edição acima dela, então o achado é reconhecido pela regra e pelo texto da
// linha. A complexidade é apontada no cabeçalho da função: a conta maior que a da base também é nova.
export function newDiagnostics(current, base, lineText) {
  const known = new Map();
  const keyOf = (d, side) =>
    [
      d.location?.path,
      d.code?.value,
      lineText(side, d.location?.path, d.location?.range?.start?.line),
    ].join('\n');
  for (const d of base) {
    const key = keyOf(d, 'base');
    known.set(key, [...(known.get(key) ?? []), complexityOf(d.message)]);
  }
  return current.filter((d) => {
    const seen = known.get(keyOf(d, 'head')) ?? [];
    const match = seen.findIndex((was) => complexityOf(d.message) <= was);
    if (match === -1) return true;
    seen.splice(match, 1);
    return false;
  });
}

function reader(roots) {
  const files = new Map();
  return (side, file, line) => {
    const full = path.resolve(roots[side], file ?? '');
    if (!files.has(full))
      files.set(full, existsSync(full) ? readFileSync(full, 'utf8').split('\n') : []);
    return files.get(full)[line - 1]?.trim() ?? '';
  };
}

export function renderMarkdown(diagnostics, { repo = '', sha = '' } = {}) {
  const lines = ['## 🧠 Code smells e complexidade', ''];
  if (diagnostics.length === 0) {
    lines.push('✅ Este PR não acrescentou code smells nem complexidade.');
    return lines.join('\n');
  }

  lines.push(
    `❌ **${diagnostics.length}** achado(s) que a base não tinha. Clique num lugar para ir à linha.`,
    '',
    '| Lugar | Regra | Achado |',
    '| --- | --- | --- |',
  );
  for (const d of diagnostics) {
    const file = d.location?.path ?? '';
    const line = d.location?.range?.start?.line ?? '';
    const rule = d.code?.value ?? '';
    const message = (d.message ?? '')
      .replace(/</g, '&lt;')
      .replace(/\|/g, '\\|')
      .replace(/\n/g, ' ');
    lines.push(`| ${fileLink(repo, sha, file, line)} | \`${rule}\` | ${message} |`);
  }
  return lines.join('\n');
}

const escapeData = (s) =>
  String(s ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
const escapeProp = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

// Os comandos `::error` anotam o diff sem criar outra verificação.
export function toAnnotations(diagnostics) {
  return diagnostics.map((d) => {
    const file = escapeProp(d.location?.path ?? '');
    const line = d.location?.range?.start?.line ?? 1;
    const col = d.location?.range?.start?.column ?? 1;
    const rule = d.code?.value ?? '';
    const message = escapeData(`${d.message ?? ''}${rule ? ` (${rule})` : ''}`);
    return `::error file=${file},line=${line},col=${col},title=${escapeProp(rule)}::${message}`;
  });
}

const HEADING = '## 🧠 Code smells e complexidade';

function toolErrorMarkdown(message) {
  return `${HEADING}\n\n> [!WARNING]\n> ${message}. É erro da ferramenta, não um achado. Veja os logs do job.`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(args.repoRoot);

  // O eslint só roda com arquivos alterados, e o formatador sempre gera um documento: entrada vazia ou
  // inválida quer dizer que o próprio eslint falhou.
  const raw = existsSync(args.in) ? readFileSync(args.in, 'utf8').trim() : '';
  if (!raw) {
    if (args.markdownOut)
      writeFileSync(args.markdownOut, toolErrorMarkdown('O ESLint não gerou saída') + '\n');
    console.error('eslint-report: entrada vazia, tratada como falha da ferramenta.');
    process.exit(1);
  }
  let rdjson;
  try {
    rdjson = JSON.parse(raw);
  } catch (error) {
    if (args.markdownOut)
      writeFileSync(
        args.markdownOut,
        toolErrorMarkdown('A saída do ESLint não é um rdjson válido') + '\n',
      );
    console.error(`eslint-report: rdjson inválido: ${error.message}`);
    process.exit(1);
  }

  const relativized = relativizeDiagnostics(rdjson, repoRoot);
  if (args.baseIn) {
    const baseRoot = path.resolve(repoRoot, args.baseRoot);
    let base;
    try {
      base = relativizeDiagnostics(JSON.parse(readFileSync(args.baseIn, 'utf8')), baseRoot);
    } catch (error) {
      if (args.markdownOut)
        writeFileSync(
          args.markdownOut,
          toolErrorMarkdown('Não consegui ler os achados da base') + '\n',
        );
      console.error(`eslint-report: base inválida: ${error.message}`);
      process.exit(1);
    }
    relativized.diagnostics = newDiagnostics(
      relativized.diagnostics,
      base.diagnostics,
      reader({ head: repoRoot, base: baseRoot }),
    );
  }
  const count = relativized.diagnostics.length;

  if (args.markdownOut) {
    writeFileSync(
      args.markdownOut,
      renderMarkdown(relativized.diagnostics, { repo: args.repo, sha: args.sha }) + '\n',
    );
  }
  if (args.annotate) {
    for (const annotation of toAnnotations(relativized.diagnostics)) console.log(annotation);
  }

  console.error(`sonar-lint: ${count} achado(s) novo(s).`);
  process.exit(count > 0 ? 1 : 0);
}

if (process.argv[1]?.endsWith('eslint-report.mjs')) {
  main();
}
