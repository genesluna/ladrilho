#!/usr/bin/env node
// Lê o quality-gate.properties e imprime uma linha QG_*=valor por ajuste.
// Uso: node load-config.mjs [--file quality-gate.properties] [--github-env]

import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const PREFIX = 'qualitygate.';

export const DEFAULTS = {
  'coverage.threshold': '60',
  'coverage.blocking': 'true',
  'coverage.workspaces': 'packages/engine,apps/nest-server,apps/web',
  'coverage.sourceRoots':
    'packages/engine/src,packages/shared/src,apps/nest-server/src,apps/web/src',
  'coverage.exclusions': '',
  'smells.globs': '*.ts,*.tsx',
  'smells.cognitiveComplexity': '15',
  'duplication.paths': 'packages/engine/src,packages/shared/src,apps/nest-server/src,apps/web/src',
  'sast.configs': 'p/typescript,p/javascript,p/security-audit',
  'sast.paths':
    'packages/engine/src,packages/shared/src,apps/nest-server/src,apps/web/src,scripts,deploy,Dockerfile,.github/workflows',
  enforce: 'false',
};

export function parseProperties(text) {
  const entries = {};
  let buffer = null;

  const commit = () => {
    const eq = buffer.indexOf('=');
    if (eq !== -1) entries[buffer.slice(0, eq).trim()] = buffer.slice(eq + 1).trim();
    buffer = null;
  };

  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (buffer === null) {
      const trimmed = line.replace(/^\s+/, '');
      if (trimmed === '' || trimmed.startsWith('#')) continue;
      buffer = trimmed;
    } else {
      buffer += line.trim();
    }

    if (buffer.endsWith('\\')) {
      buffer = buffer.slice(0, -1);
      continue;
    }
    commit();
  }
  if (buffer !== null) commit();
  return entries;
}

export function loadConfig(filePath) {
  const config = { ...DEFAULTS };
  if (filePath && existsSync(filePath)) {
    const props = parseProperties(readFileSync(filePath, 'utf8'));
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith(PREFIX)) config[key.slice(PREFIX.length)] = value;
    }
  }
  return config;
}

const toSpaceList = (s) =>
  String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .join(' ');

// Um erro de digitação não pode virar aviso: só um `false` explícito relaxa.
const blockingUnlessFalse = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase() === 'false'
    ? 'false'
    : 'true';

export function toEnv(config) {
  return {
    QG_COVERAGE_THRESHOLD: config['coverage.threshold'],
    QG_COVERAGE_BLOCKING: blockingUnlessFalse(config['coverage.blocking']),
    QG_COVERAGE_WORKSPACES: toSpaceList(config['coverage.workspaces']),
    QG_COVERAGE_SOURCE_ROOTS: toSpaceList(config['coverage.sourceRoots']),
    QG_COVERAGE_EXCLUSIONS: toSpaceList(config['coverage.exclusions']),
    QG_SMELLS_GLOBS: toSpaceList(config['smells.globs']),
    QG_SMELLS_COMPLEXITY: config['smells.cognitiveComplexity'],
    QG_DUPLICATION_PATHS: toSpaceList(config['duplication.paths']),
    QG_SAST_CONFIGS: toSpaceList(config['sast.configs']),
    QG_SAST_PATHS: toSpaceList(config['sast.paths']),
    QG_ENFORCE: config['enforce'],
  };
}

function main() {
  const argv = process.argv.slice(2);
  const fileIdx = argv.indexOf('--file');
  const filePath = fileIdx !== -1 ? argv[fileIdx + 1] : 'quality-gate.properties';

  const env = toEnv(loadConfig(filePath));
  // Uma quebra de linha no valor criaria outras variáveis no $GITHUB_ENV.
  const lines = Object.entries(env).map(
    ([k, v]) => `${k}=${String(v ?? '').replace(/[\r\n]+/g, ' ')}`,
  );

  if (argv.includes('--github-env') && process.env.GITHUB_ENV) {
    appendFileSync(process.env.GITHUB_ENV, lines.join('\n') + '\n');
  }
  for (const line of lines) console.log(line);
}

if (process.argv[1]?.endsWith('load-config.mjs')) {
  main();
}
