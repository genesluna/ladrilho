/**
 * `pnpm --filter @ladrilho/nest-server batch <tema> <pasta>` passa um lote de candidatas pelos três filtros e pela releitura do GUIA.md.
 * O comando é o mesmo todas as vezes: ele olha o que já há na pasta e escreve o arquivo seguinte.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { plain } from '@ladrilho/shared';
import { clashes, doubts, problems, reading } from './check.ts';
import { echo } from './echo.ts';
import { entries, readWords, type Source } from './files.ts';

/** Uma palavra cheia em comum já reprova: barra algumas boas, e por isso se escreve com sobra. */
export const SHARED = 1;

/** As perguntas do GUIA.md, na ordem em que o leitor responde. */
export const QUESTIONS = ['fato', 'resposta única', 'nível', 'interesse', 'respeito'];

/** O que saiu do lote, e por quê. */
export interface Out {
  entry: Source;
  why: string;
}

export interface Sorted {
  kept: Source[];
  out: Out[];
}

function sort(list: Source[], fault: (e: Source) => string | undefined): Sorted {
  const kept: Source[] = [];
  const out: Out[] = [];
  for (const entry of list) {
    const why = fault(entry);
    if (why) out.push({ entry, why });
    else kept.push(entry);
  }
  return { kept, out };
}

/**
 * Filtro 1, só com regras: o mesmo lote e o mesmo banco dão sempre o mesmo resultado. Cada candidata se mede com o banco e com
 * as que já passaram, porque a reprovada não entra e não pode derrubar outra.
 */
export function sift(list: Source[], theme: string, bank: Record<string, Source[]>): Sorted {
  // Só pode haver conflito com quem tem a mesma resposta ou a mesma dica; olhar o banco inteiro a cada uma seria lento.
  const near = new Map<string, Source[]>();
  const keys = (e: Source) => [e.grid, reading(e.clue)];
  const add = (e: Source) => keys(e).forEach((key) => near.set(key, [...(near.get(key) ?? []), e]));
  Object.values(bank).flat().forEach(add);
  return sort(list, (e) => {
    const all = [...new Set([...keys(e).flatMap((key) => near.get(key) ?? []), e])];
    const found = [
      ...problems(all.filter((o) => o.theme === theme)),
      ...clashes(all),
      ...doubts(all),
    ].find((f) => f.entries.includes(e));
    const same = echo(
      e.clue,
      all.filter((o) => o !== e && o.grid === e.grid).map((o) => o.clue),
      SHARED,
    );
    const why = found?.what ?? (same && `parecida com "${same}"`);
    if (!why) add(e);
    return why;
  });
}

/** Letras que os cruzamentos já teriam dado: uma sim, uma não. Na leve, a dica tem de bastar sozinha. */
export const crossed = ({ grid, level }: Source) =>
  [...grid].map((c, k) => (level > 1 && k % 2 ? c : '_')).join('');

/** A prova às cegas: tudo o que a mesa vê, e nada da resposta. */
export const exam = (list: Source[]) =>
  list.map((e) => `${e.line}|${e.clue}|${e.grid.length}|${crossed(e)}`).join('\n');

/** A folha dos critérios, com as dicas que a resposta já tem. */
export function sheet(list: Source[], bank: Record<string, Source[]>): string {
  const all = Object.values(bank).flat();
  return list
    .map((e) => {
      const old = all.filter((o) => o.grid === e.grid).map((o) => o.clue);
      return [
        `${e.line}|${e.answer}|${e.clue}|${e.level}`,
        ...new Set(old.map((clue) => `    já tem: ${clue}`)),
      ].join('\n');
    })
    .join('\n');
}

/** `número|a, b, c` por linha. */
function replies(text: string): Map<number, string[]> {
  const rows = text.split(/\r?\n/).filter((row) => row.includes('|'));
  return new Map(
    rows.map((row) => {
      const [line, said] = row.split('|');
      return [Number(line), said.split(',').map((part) => part.trim())];
    }),
  );
}

/** A palavra entra no lugar da resposta, com as letras que a prova mostrou? */
const fits = (word: string, e: Source) =>
  word.length === e.grid.length && [...crossed(e)].every((c, k) => c === '_' || c === word[k]);

/** Filtro 2: quem não viu a resposta tem de chegar a ela, e só a ela. */
export function solved(list: Source[], text: string): Sorted {
  const said = replies(text);
  return sort(list, (e) => {
    const guesses = said.get(e.line)?.filter(Boolean) ?? [];
    if (!guesses.length) return 'às cegas, sem resposta';
    if (plain(guesses[0]) !== e.grid) return `às cegas, deu "${guesses[0]}"`;
    const other = guesses.find((g) => plain(g) !== e.grid && fits(plain(g), e));
    return other && `às cegas, "${other}" também cabe`;
  });
}

/** Filtro 3: só passa quem tem "sim" em tudo. Dúvida, voto faltando ou voto fora do formato reprovam. */
export function voted(list: Source[], text: string): Sorted {
  const said = replies(text);
  return sort(list, (e) => {
    const votes = said.get(e.line);
    if (votes?.length !== QUESTIONS.length) return 'sem os cinco votos';
    const no = QUESTIONS.filter((_, k) => votes[k].toLowerCase() !== 'sim');
    return no.length ? `critério: ${no.join(', ')}` : undefined;
  });
}

/** Releitura: quem cuida do lote tira o que passou nos filtros, mas ficou abaixo do que o banco já tem. */
export function reread(list: Source[], text: string): Sorted {
  const cuts = new Map(
    text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => {
        const [number, why = ''] = line.split('|');
        return [Number(number), why.trim()];
      }),
  );
  const strange = [...cuts].find(([number, why]) => !why || !list.some((e) => e.line === number));
  if (strange)
    throw new Error(`cortes.txt: ${strange[0]} não está em finalistas.txt ou não diz o motivo.`);
  return sort(list, (e) => cuts.get(e.line));
}

const row = (e: Source) => `${e.answer}|${e.clue}|${e.level}`;

/** O que vai na descrição do PR. */
export function summary(
  total: number,
  kept: Source[],
  stages: [name: string, out: Out[]][],
): string {
  return [
    `${total} candidatas, ${kept.length} aprovadas.`,
    ...stages.flatMap(([name, out]) => [
      '',
      `## ${name}: ${out.length} fora`,
      '',
      ...out.map(({ entry, why }) => `- ${row(entry)} (${why})`),
    ]),
    '',
  ].join('\n');
}

/** Leva o lote até onde os arquivos da pasta permitem e diz o próximo passo. */
export function advance(theme: string, dir: string, bank: Record<string, Source[]>): string {
  const at = (name: string) => join(dir, name);
  const read = (name: string) =>
    existsSync(at(name)) ? readFileSync(at(name), 'utf8') : undefined;
  /** Quem já respondeu viu estes números: se a lista mudou, as respostas são de outra. */
  const freeze = (name: string, text: string) => {
    if ((read(name) ?? text) !== text)
      throw new Error(`${name} é de outra versão do lote ou do banco. Comece outra pasta.`);
    writeFileSync(at(name), text);
  };
  const list = entries(theme, readFileSync(at('candidatas.txt'), 'utf8'));
  const rules = sift(list, theme, bank);
  freeze('prova.txt', exam(rules.kept));
  const answers = read('respostas.txt');
  if (answers === undefined)
    return `regras: ${rules.kept.length} de ${list.length} passaram. Falta respostas.txt, às cegas, a partir de prova.txt.`;
  const blind = solved(rules.kept, answers);
  freeze('leitura.txt', sheet(blind.kept, bank));
  const votes = read('votos.txt');
  if (votes === undefined)
    return `às cegas: ${blind.kept.length} de ${rules.kept.length} passaram. Falta votos.txt, a partir de leitura.txt.`;
  const judged = voted(blind.kept, votes);
  freeze('finalistas.txt', judged.kept.map((e) => `${e.line}|${row(e)}`).join('\n'));
  const cuts = read('cortes.txt');
  if (cuts === undefined)
    return `critérios: ${judged.kept.length} de ${blind.kept.length} passaram. Falta cortes.txt, da releitura de finalistas.txt.`;
  const final = reread(judged.kept, cuts);
  writeFileSync(at('aprovadas.txt'), final.kept.map((e) => `${row(e)}\n`).join(''));
  writeFileSync(
    at('resumo.md'),
    summary(list.length, final.kept, [
      ['Regras', rules.out],
      ['Às cegas', blind.out],
      ['Critérios', judged.out],
      ['Releitura', final.out],
    ]),
  );
  return `releitura: ficaram ${final.kept.length} de ${judged.kept.length}. Veja aprovadas.txt e resumo.md.`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [theme, dir] = process.argv.slice(2);
  const bank = readWords();
  if (!dir || !bank[theme]) throw new Error('Uso: batch <tema> <pasta com candidatas.txt>');
  // O pnpm roda o comando dentro do pacote; a pasta é relativa a quem chamou.
  console.log(advance(theme, resolve(process.env.INIT_CWD ?? '.', dir), bank));
}
