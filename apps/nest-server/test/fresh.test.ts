import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { wordsAt } from '../src/words/fresh.ts';

/** Nada da configuração de quem roda: assinatura de commit e fim de linha mudam de uma máquina para outra. */
const quiet = [
  'user.name=t',
  'user.email=t@t',
  'commit.gpgsign=false',
  'core.autocrlf=false',
].flatMap((setting) => ['-c', setting]);

describe('o banco de palavras na base do PR', () => {
  let dir: string;
  const git = (...args: string[]) => execFileSync('git', [...quiet, ...args], { cwd: dir });
  const commit = (path: string, text: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
    git('add', '-A');
    git('commit', '-qm', path);
  };
  const clues = () => wordsAt('base', dir).map((e) => `${e.theme}: ${e.answer} | ${e.clue}`);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'base-'));
    git('init', '-qb', 'base');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('acha a pasta com o nome antigo quando a base é de antes da mudança', () => {
    commit('apps/server/words/dev.txt', 'Onda|Vai e vem|1\n');
    git('switch', '-qc', 'pr');
    git('mv', 'apps/server', 'apps/nest-server');
    git('commit', '-qm', 'muda o nome');
    expect(clues()).toEqual(['dev: Onda | Vai e vem']);
  });

  it('compara com o ponto em que a branch saiu, só com os temas', () => {
    commit('apps/nest-server/words/GUIA.md', '# Guia\n');
    commit('apps/nest-server/words/qa.txt', 'Teste|Pega o bug|1\n');
    git('switch', '-qc', 'pr');
    commit('apps/nest-server/words/qa.txt', 'Teste|Pega o bug|1\nMassa|Vai ao forno|1\n');
    git('switch', '-q', 'base');
    commit('apps/nest-server/words/dev.txt', 'Onda|Vai e vem|1\n');
    git('switch', '-q', 'pr');
    expect(clues()).toEqual(['qa: Teste | Pega o bug']);
  });

  it('para em vez de tratar todas as dicas como novas quando não acha a pasta', () => {
    commit('LEIAME.txt', 'nada\n');
    expect(clues).toThrow('Não achei o banco de palavras em base');
  });
});
