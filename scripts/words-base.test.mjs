import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { wordsAt } from './words-base.mjs';

/** Nada da configuração de quem roda: assinatura de commit e fim de linha mudam de uma máquina para outra. */
const quiet = [
  'user.name=t',
  'user.email=t@t',
  'commit.gpgsign=false',
  'core.autocrlf=false',
].flatMap((setting) => ['-c', setting]);

describe('o banco de palavras na base do PR', () => {
  let dir;
  const git = (...args) => execFileSync('git', [...quiet, ...args], { cwd: dir });
  const commit = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
    git('add', '-A');
    git('commit', '-qm', path);
  };
  const words = () => Object.fromEntries(wordsAt('base', dir));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'base-'));
    git('init', '-qb', 'base');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('acha a pasta com o nome antigo quando a base é de antes da mudança', () => {
    commit('apps/nest-server/words/dev.txt', 'Onda|Vai e vem|1\n');
    git('switch', '-qc', 'pr');
    git('mv', 'apps/nest-server/words', 'words');
    git('commit', '-qm', 'muda de pasta');
    assert.deepEqual(words(), { 'dev.txt': 'Onda|Vai e vem|1\n' });
  });

  it('compara com o ponto em que a branch saiu, só com os temas', () => {
    commit('words/GUIA.md', '# Guia\n');
    commit('words/qa.txt', 'Teste|Pega o bug|1\n');
    git('switch', '-qc', 'pr');
    commit('words/qa.txt', 'Teste|Pega o bug|1\nMassa|Vai ao forno|1\n');
    git('switch', '-q', 'base');
    commit('words/dev.txt', 'Onda|Vai e vem|1\n');
    git('switch', '-q', 'pr');
    assert.deepEqual(words(), { 'qa.txt': 'Teste|Pega o bug|1\n' });
  });

  it('para em vez de tratar todas as dicas como novas quando não acha a pasta', () => {
    commit('LEIAME.txt', 'nada\n');
    assert.throws(words, /Não achei o banco de palavras em base/);
  });
});
