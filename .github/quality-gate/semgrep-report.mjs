#!/usr/bin/env node
// Do SARIF do Semgrep para a tabela de segurança e, com --github-annotations, para linhas `::error`.
// Sai com 1 quando há achados.
// Uso: node semgrep-report.mjs --in semgrep.sarif --repo-root . --markdown-out report-semgrep.md

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { fileLink } from './gh-link.mjs';

const toPosix = (p) => p.replace(/\\/g, '/');

export function parseArgs(argv) {
  const args = {
    in: '',
    repoRoot: process.cwd(),
    srcPrefix: '/src',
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
      case '--src-prefix':
        args.srcPrefix = argv[++i];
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
  if (!args.in) throw new Error('Missing required --in <sarif>');
  return args;
}

export function normalizeUri(uri, repoRoot, srcPrefix = '/src') {
  const p = toPosix(uri ?? '').replace(/^file:\/\//, '');
  const prefix = toPosix(srcPrefix).replace(/\/$/, '');
  let rel;
  if (prefix && (p === prefix || p.startsWith(prefix + '/'))) {
    rel = p.slice(prefix.length + 1);
  } else if (path.isAbsolute(p)) {
    rel = toPosix(path.relative(repoRoot, p));
  } else {
    rel = p;
  }
  // Caminho fora do repositório não casa com o diff: fica só o nome do arquivo.
  if (!rel || rel.startsWith('../')) return p.split('/').pop() ?? rel;
  return rel;
}

export function extractFindings(sarif, repoRoot, srcPrefix) {
  const findings = [];
  for (const run of sarif.runs ?? []) {
    for (const result of run.results ?? []) {
      const loc = result.locations?.[0]?.physicalLocation;
      findings.push({
        file: normalizeUri(loc?.artifactLocation?.uri, repoRoot, srcPrefix),
        line: loc?.region?.startLine ?? '',
        col: loc?.region?.startColumn ?? 1,
        rule: result.ruleId ?? '',
        level: result.level ?? 'error',
        message: (result.message?.text ?? '').split('\n')[0],
      });
    }
  }
  return findings;
}

/** Uma execução que não terminou bem não mediu nada, mesmo com zero achados. */
export function failedInvocations(sarif) {
  const failures = [];
  for (const run of sarif.runs ?? []) {
    for (const invocation of run.invocations ?? []) {
      if (invocation.executionSuccessful === false) {
        const notes = (invocation.toolExecutionNotifications ?? [])
          .map((n) => n.message?.text)
          .filter(Boolean);
        failures.push(notes.join(' ') || 'executionSuccessful=false');
      }
    }
  }
  return failures;
}

const escapeData = (s) =>
  String(s ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
const escapeProp = (s) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

export function toAnnotations(findings) {
  return findings.map((f) => {
    const file = escapeProp(f.file ?? '');
    const line = f.line || 1;
    const col = f.col || 1;
    const message = escapeData(`${f.message ?? ''}${f.rule ? ` (${f.rule})` : ''}`);
    return `::error file=${file},line=${line},col=${col},title=${escapeProp(f.rule ?? '')}::${message}`;
  });
}

export function renderMarkdown(findings, { repo = '', sha = '' } = {}) {
  const lines = ['## 🔒 Segurança (Semgrep)', ''];
  if (findings.length === 0) {
    lines.push('✅ Nenhum achado de segurança no código alterado.');
    return lines.join('\n');
  }
  lines.push(
    `❌ **${findings.length}** achado(s). Clique num lugar para ir à linha.`,
    '',
    '| Lugar | Regra | Achado |',
    '| --- | --- | --- |',
  );
  for (const f of findings) {
    const message = (f.message ?? '').replace(/</g, '&lt;').replace(/\|/g, '\\|');
    lines.push(`| ${fileLink(repo, sha, f.file, f.line)} | \`${f.rule}\` | ${message} |`);
  }
  return lines.join('\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(args.repoRoot);

  const heading = '## 🔒 Segurança (Semgrep)';
  const toolError = (message) => {
    if (args.markdownOut) {
      writeFileSync(
        args.markdownOut,
        `${heading}\n\n> [!WARNING]\n> ${message}. É erro da ferramenta, não um achado. Veja os logs do job.\n`,
      );
    }
    console.error(`semgrep-report: ${message}`);
    process.exit(1);
  };

  // Varredura limpa também gera SARIF: arquivo ausente ou vazio quer dizer que o Semgrep falhou.
  const raw = existsSync(args.in) ? readFileSync(args.in, 'utf8').trim() : '';
  if (!raw) toolError('O Semgrep não gerou SARIF');

  let sarif;
  try {
    sarif = JSON.parse(raw);
  } catch (error) {
    toolError(`O SARIF do Semgrep não é um JSON válido: ${error.message}`);
  }

  const failed = failedInvocations(sarif);
  if (failed.length > 0) toolError(`O Semgrep avisou que a execução falhou: ${failed.join('; ')}`);

  const findings = extractFindings(sarif, repoRoot, args.srcPrefix);
  if (args.markdownOut) {
    writeFileSync(
      args.markdownOut,
      renderMarkdown(findings, { repo: args.repo, sha: args.sha }) + '\n',
    );
  }
  if (args.annotate) {
    for (const annotation of toAnnotations(findings)) console.log(annotation);
  }

  console.error(`semgrep: ${findings.length} achado(s).`);
  process.exit(findings.length > 0 ? 1 : 0);
}

if (process.argv[1]?.endsWith('semgrep-report.mjs')) {
  main();
}
