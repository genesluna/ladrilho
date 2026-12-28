#!/usr/bin/env node
// Monta o comentário do PR com as variáveis RESULT_<LANE> e os reports/report-<lane>.md, e decide a
// saída: com --enforce true, sai com 1 quando uma lane que bloqueia falhou.
//
// Resultados: success | warning | failure | skipped | cancelled. Só `success` passa uma lane que
// bloqueia, mais o `warning` da cobertura (patch abaixo do mínimo com coverage.blocking=false). O
// resto, inclusive pulada, cancelada ou sem resultado, quer dizer que ela não mediu, e bloqueia.
//
// Uso: node build-comment.mjs --enforce <true|false> --out reports/summary.md

import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export function lanes(env = process.env) {
  const threshold = env.QG_COVERAGE_THRESHOLD || '60';
  const coverageNote =
    env.QG_COVERAGE_BLOCKING === 'false' ? ', abaixo disso só avisa' : ', abaixo disso reprova';
  return [
    {
      key: 'coverage',
      label: `Testes e cobertura do patch (linhas novas ≥ ${threshold}%${coverageNote})`,
      blocking: true,
    },
    // Vem do job `rust` do ci.yml. Não tem relatório: a falha está nos logs dele.
    {
      key: 'rust',
      label: 'Servidor em Rust (formato, clippy, testes e, se mudou, a imagem)',
      blocking: true,
    },
    { key: 'sonar', label: 'Code smells e complexidade', blocking: true },
    { key: 'jscpd', label: 'Duplicação', blocking: true },
    { key: 'semgrep', label: 'Segurança (Semgrep)', blocking: true },
  ];
}

export function parseArgs(argv) {
  const args = { enforce: false, out: '' };
  for (let i = 0; i < argv.length; i++) {
    // `True`, `TRUE` ou ` true `, da configuração ou da variável do repositório, também valem.
    if (argv[i] === '--enforce') args.enforce = String(argv[++i]).trim().toLowerCase() === 'true';
    else if (argv[i] === '--out') args.out = argv[++i];
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return args;
}

function icon(result, blocking) {
  if (result === 'success') return '✅ passou';
  if (result === 'warning') return '⚠️ aviso (não bloqueia)';
  if (result === 'failure') return blocking ? '❌ reprovou' : '⚠️ achados';
  if (result === 'skipped') return '⏭️ pulada';
  return `⚠️ ${result ?? 'desconhecido'}`;
}

function readReport(key) {
  const path = `reports/report-${key}.md`;
  if (!existsSync(path)) return '';
  return readFileSync(path, 'utf8').trim();
}

// O GitHub recusa comentário com mais de 65536 caracteres. Corta num ponto limpo e fecha os
// <details> que ficaram abertos.
export function truncateForGitHub(body, max = 60000) {
  if (body.length <= max) return body;
  const detailsEnd = body.lastIndexOf('</details>', max);
  let cut = detailsEnd !== -1 ? detailsEnd + '</details>'.length : body.lastIndexOf('\n', max);
  if (cut <= 0) cut = max;
  let out = body.slice(0, cut);
  const opened = (out.match(/<details/g) ?? []).length;
  const closed = (out.match(/<\/details>/g) ?? []).length;
  out += '</details>'.repeat(Math.max(0, opened - closed));
  return (
    out +
    '\n\n> [!NOTE]\n> Comentário cortado pelo limite do GitHub. A lista completa está nos logs do job.'
  );
}

export function collectLaneResults(env = process.env) {
  const rows = [];
  const details = [];
  let blockingFailure = false;
  let warning = false;

  for (const lane of lanes(env)) {
    const result = env[`RESULT_${lane.key.toUpperCase()}`] ?? 'unknown';
    const passed = result === 'success' || (lane.key === 'coverage' && result === 'warning');
    if (lane.blocking && !passed) blockingFailure = true;
    if (result === 'warning') warning = true;
    rows.push(`| ${lane.label} | ${icon(result, lane.blocking)} |`);

    const report = readReport(lane.key);
    if (report) {
      const open = result === 'failure' || result === 'warning' ? ' open' : '';
      details.push(`<details${open}>\n<summary>${lane.label}</summary>\n\n${report}\n\n</details>`);
    }
  }

  return { rows, details, blockingFailure, warning };
}

export function buildBanner(blockingFailure, enforce, warning = false) {
  if (blockingFailure && enforce) {
    return '> [!CAUTION]\n> O gate reprovou: uma ou mais verificações que bloqueiam não passaram.';
  }
  if (blockingFailure) {
    return '> [!WARNING]\n> Há achados em verificações que bloqueiam. O gate está em modo de aviso e **não** impede o merge.';
  }
  if (warning) {
    return '> [!NOTE]\n> Tudo o que bloqueia passou. A cobertura do patch está abaixo do mínimo, mas é só aviso e não impede o merge.';
  }
  return '> [!NOTE]\n> Tudo o que bloqueia passou.';
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const mode = args.enforce ? '**bloqueia o merge**' : '**só avisa** (não impede o merge)';
  const { rows, details, blockingFailure, warning } = collectLaneResults();
  const banner = buildBanner(blockingFailure, args.enforce, warning);

  const body = [
    '## 🛡️ Quality Gate',
    '',
    `Modo: ${mode}`,
    '',
    banner,
    '',
    '| Verificação | Resultado |',
    '| --- | --- |',
    ...rows,
    '',
    ...details,
    '',
    '<sub>Configuração em `quality-gate.properties` e `.github/quality-gate/`. Para rodar na sua máquina: `pnpm qg`.</sub>',
  ].join('\n');

  const out = truncateForGitHub(body);

  if (args.out) writeFileSync(args.out, out + '\n');
  else process.stdout.write(out + '\n');

  process.exit(args.enforce && blockingFailure ? 1 : 0);
}

if (process.argv[1]?.endsWith('build-comment.mjs')) {
  main();
}
