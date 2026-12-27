import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Deal } from '@ladrilho/engine';
import {
  CRAFT_THEMES,
  LEVEL_DEFAULT,
  plain,
  type Level,
  type RankRow,
  type Rating,
  type ThemeId,
} from '@ladrilho/shared';
import { DB, type Db } from '../db/db.ts';
import type { MatchRecord, Used } from '../game/room.ts';
import { readWords, type Entry } from './files.ts';

/**
 * O que cada nível de partida prefere, por nível de palavra. No leve, as difíceis nem
 * entram; no difícil, as leves ainda servem de liga, porque sem elas a grade não fecha.
 */
const FIT: Record<Level, Record<Level, number | null>> = {
  1: { 1: 5, 2: 0, 3: null },
  2: { 1: 0, 2: 3, 3: 1 },
  3: { 1: 0, 2: 4, 3: 8 },
};

/**
 * Quanto uma palavra perde de preferência ao sair, e em quantos dias recupera tudo. Com 30 dias, quem joga uma vez por
 * semana revia 12% das palavras em até cinco rodadas, quase sempre com a mesma dica; com 60, 1 ou 2%. Mais que isso
 * tira palavras do tema.
 */
const TIRED = 40;
const REST_DAYS = 60;
/** Quantas palavras precisam ir à mesa depois dela para o cansaço cair à metade: umas quinze rodadas. */
const HALF = 1500;

/** Na escolha da dica, quanto vale ela ser de um dos temas pedidos. */
const ON_THEME = 6;

/** Dias desde que alguém da mesa viu a palavra ou a dica, ou nulo se ninguém viu. */
type Row = Entry & { word_age: number | null; clue_age: number | null };
const fatigue = (age: number | null) =>
  age === null ? 0 : TIRED * Math.max(0, 1 - age / REST_DAYS);
/**
 * Quanto perde a dica que a mesa já viu, mesmo depois do descanso. Sem isso, a inédita empatava com a vista, e na Mistura
 * seis em cada dez palavras que voltavam traziam a mesma dica. Com o desempate, vai a 3,5: em 4, a inédita de outro tema
 * já tirava da grade a do tema pedido.
 */
const SEEN = 3;
/**
 * Entre as dicas da mesma palavra, a descansada ganha de qualquer cansada. No mesmo nível e tema, a inédita ganha da já
 * vista, e a mais antiga da mais recente.
 */
const stale = (age: number | null) => {
  if (age === null) return 0;
  return age < REST_DAYS ? 100 - age : SEEN + REST_DAYS / (age + REST_DAYS);
};

/** Uma dica que incomodou alguém, com os arquivos em que ela está hoje. */
export interface Review {
  themes: string[];
  answer: string;
  clue: string;
  opened: number;
  votes: Partial<Record<Rating, number>>;
}

@Injectable()
export class WordsService implements OnModuleInit {
  private readonly log = new Logger('Palavras');

  constructor(@Inject(DB) private readonly db: Db) {}

  async onModuleInit() {
    const total = await this.seed(readWords());
    this.log.log(`${total} palavras ativas`);
  }

  /** Alinha o banco com os arquivos, sem tocar no que foi editado à mão no Postgres. */
  async seed(files: Record<string, Entry[]>): Promise<number> {
    for (const [theme, list] of Object.entries(files)) {
      const cols = [
        list.map((e) => e.grid),
        list.map((e) => e.clue),
        list.map((e) => e.answer),
        list.map((e) => e.level),
      ];
      const byHand = `(select grid from words where theme = $1 and origin = 'manual')`;
      await this.db.query(
        `insert into words (theme, grid, clue, answer, level, origin)
         select distinct on (g, c) $1, g, c, a, l, 'arquivo' from unnest($2::text[], $3::text[], $4::text[], $5::int[]) as t(g, c, a, l)
         where g not in ${byHand}
         on conflict (theme, grid, clue) do update set answer = excluded.answer, level = excluded.level, active = true`,
        [theme, ...cols],
      );
      // Sai o que deixou o arquivo e o que alguém reescreveu à mão.
      await this.db.query(
        `update words w set active = false where theme = $1 and origin = 'arquivo' and active
         and (grid in ${byHand} or not exists (select from unnest($2::text[], $3::text[]) as t(g, c) where g = w.grid and c = w.clue))`,
        [theme, cols[0], cols[1]],
      );
    }
    const { rows } = await this.db.query<{ n: number }>(
      'select count(*)::int as n from words where active',
    );
    return rows[0].n;
  }

  /**
   * Candidatas para uma partida, uma dica por palavra: as dos temas escolhidos têm
   * preferência na grade, as demais fecham os cruzamentos. A Mistura leva um terço de
   * palavras do ofício.
   *
   * O que alguém da mesa (`people`) viu há pouco perde a preferência e a recupera aos
   * poucos, a mais antiga antes da mais recente. Nada é retirado: toda grade depende das
   * curtas, e sem elas nenhuma fecha.
   *
   * `last_used_at` e `clue_used_at` são de antes de existir `seen_clues`, quando o descanso
   * era do servidor inteiro. Ninguém mais os grava, e eles valem para todos até vencer.
   */
  async deal(
    themes: ThemeId[],
    level: Level = LEVEL_DEFAULT,
    people: string[] = [],
  ): Promise<Deal> {
    const { rows } = await this.db.query<Row>(
      `with clues as (select grid, clue, max(seen_at) as at from seen_clues where person = any($1) group by grid, clue),
            grids as (select grid, max(at) as at from clues group by grid),
            old as (select now() - make_interval(days => $2) as at)
       select w.answer, w.grid, w.clue, w.theme, w.level,
              (extract(epoch from now() - greatest(g.at, case when w.last_used_at > old.at then w.last_used_at end)) / 86400)::float8 as word_age,
              (extract(epoch from now() - greatest(c.at, case when w.clue_used_at > old.at then w.clue_used_at end)) / 86400)::float8 as clue_age
       from words w cross join old
       left join grids g on g.grid = w.grid
       left join clues c on c.grid = w.grid and c.clue = w.clue
       where w.active order by random()`,
      [people, REST_DAYS],
    );
    const mix = themes.includes('mistura');
    const asked = (e: Entry) => !mix && (themes as string[]).includes(e.theme);
    const best = new Map<string, { row: Row; score: number }>();
    for (const row of rows) {
      const fit = FIT[level][row.level];
      if (fit === null) continue;
      const score = fit + (asked(row) ? ON_THEME : 0) - stale(row.clue_age);
      if (score > (best.get(row.grid)?.score ?? -Infinity)) best.set(row.grid, { row, score });
    }
    // O dia não distingue quem saiu há uma rodada de quem saiu há dez; a fila de saída, sim.
    const since = new Map(
      [...best.values()]
        .filter((b) => b.row.word_age !== null)
        .sort((a, b) => a.row.word_age! - b.row.word_age!)
        .map((b, k) => [b.row.grid, k]),
    );
    const chosen = [...best.values()]
      .map(({ row: { word_age, clue_age: _, ...e } }) => ({
        ...e,
        fit: FIT[level][e.level]! - (fatigue(word_age) * HALF) / (HALF + (since.get(e.grid) ?? 0)),
      }))
      .sort((a, b) => b.fit - a.fit);
    if (!mix) return { main: chosen.filter(asked), filler: chosen.filter((e) => !asked(e)) };
    const craft = (e: Entry) => CRAFT_THEMES.includes(e.theme);
    const work = chosen.filter(craft);
    const main = new Set([
      ...work,
      ...chosen.filter((e) => !craft(e) && e.theme !== 'curtas').slice(0, work.length * 2),
    ]);
    return { main: [...main], filler: chosen.filter((e) => !main.has(e)) };
  }

  /** Marca o que estas pessoas viram: para elas, a palavra descansa em todos os temas, e a dica, onde estiver. */
  async touch(used: Used[], people: string[]) {
    await this.quietly(
      this.db.query(
        `insert into seen_clues (person, grid, clue)
         select distinct p, t.grid, t.clue from unnest($1::text[]) as p, unnest($2::text[], $3::text[]) as t(grid, clue)
         on conflict (person, grid, clue) do update set seen_at = excluded.seen_at`,
        [people, used.map((u) => u.grid), used.map((u) => u.clue)],
      ),
    );
  }

  /** Um voto por pessoa e dica: votar de novo troca o anterior. */
  async rate(person: string, word: Used, themes: ThemeId[], rating: Rating) {
    await this.quietly(
      this.db.query(
        `insert into clue_votes (person, grid, clue, themes, rating) values ($1, $2, $3, $4, $5)
         on conflict (person, grid, clue) do update set rating = excluded.rating, themes = excluded.themes, voted_at = excluded.voted_at`,
        [person, word.grid, word.clue, themes.join('+'), rating],
      ),
    );
  }

  /** Uma mesa travou nesta dica e pediu a resposta. Só conta: uma linha por vez, e abrir palavras em laço encheria o banco. */
  async opened(word: Used) {
    await this.quietly(
      this.db.query(
        `insert into opened_clues (grid, clue) values ($1, $2)
         on conflict (grid, clue) do update set times = opened_clues.times + 1, opened_at = excluded.opened_at`,
        [word.grid, word.clue],
      ),
    );
  }

  /** As dicas que travaram uma mesa ou receberam voto ruim, das piores para as melhores. A que foi reescrita ou saiu some daqui. */
  async toReview(): Promise<Review[]> {
    const { rows } = await this.db.query<Review>(
      `with votes as (select grid, clue, rating, count(*)::int as n from clue_votes group by grid, clue, rating),
            tally as (select grid, clue, jsonb_object_agg(rating, n) as votes, coalesce(sum(n) filter (where rating <> 'boa'), 0)::int as bad from votes group by grid, clue)
       select array_agg(w.theme order by w.theme) as themes, min(w.answer) as answer, w.clue,
              coalesce(s.times, 0) as opened, coalesce(t.votes, '{}') as votes
       from words w left join tally t on t.grid = w.grid and t.clue = w.clue left join opened_clues s on s.grid = w.grid and s.clue = w.clue
       where w.active and (t.bad > 0 or s.times > 0)
       group by w.grid, w.clue, t.votes, t.bad, s.times
       order by coalesce(s.times, 0) + coalesce(t.bad, 0) desc, opened desc, w.clue`,
    );
    return rows;
  }

  async record(m: MatchRecord) {
    // Vitória só conta contra alguém; empate no topo vale para os dois.
    const top = Math.max(...m.players.map((p) => p.score));
    const people = m.players.map((p) => ({
      ...p,
      who: identity(p.name),
      won: m.players.length > 1 && top > 0 && p.score === top,
    }));
    const topics = people.flatMap((p) =>
      Object.entries(p.topics).map(([theme, t]) => ({ who: p.who, theme, ...t })),
    );
    const col = <T, K extends keyof T>(list: T[], key: K) => list.map((x) => x[key]);
    await this.quietly(
      this.db.query(
        `with m as (insert into matches (room, theme, pages, elapsed_ms, level) values ($1, $2, $3, $4, $19) returning id),
         t as (insert into match_topics (match_id, who, theme, points, words, misses)
               select m.id, x.* from m, unnest($14::text[], $15::text[], $16::int[], $17::int[], $18::int[]) as x)
         insert into match_players (match_id, who, name, color, avatar, score, words, assists, misses, won)
         select m.id, p.* from m, unnest($5::text[], $6::text[], $7::int[], $8::int[], $9::int[], $10::int[], $11::int[], $12::int[], $13::boolean[]) as p`,
        [
          m.room,
          m.themes.join('+'),
          m.pages.join('+'),
          Math.round(m.elapsed),
          col(people, 'who'),
          col(people, 'name'),
          col(people, 'color'),
          col(people, 'avatar'),
          col(people, 'score'),
          col(people, 'words'),
          col(people, 'assists'),
          col(people, 'misses'),
          col(people, 'won'),
          col(topics, 'who'),
          col(topics, 'theme'),
          col(topics, 'points'),
          col(topics, 'words'),
          col(topics, 'misses'),
          m.level,
        ],
      ),
    );
  }

  /** Acumulado de todas as partidas, geral ou só com as palavras de um tema. */
  async ranking(theme?: string): Promise<RankRow[]> {
    const { rows } = await this.db.query<RankRow>(
      `with latest as (
         select distinct on (who) who, name, color, avatar from match_players order by who, match_id desc
       ), totals as (
         ${
           theme
             ? `select t.who, count(distinct t.match_id) as matches, sum(t.points) as points, sum(t.words) as words, sum(t.misses) as misses
                from match_topics t where t.theme = $1 group by t.who`
             : `select who, count(*) as matches, sum(score) as points, sum(words) as words, sum(misses) as misses
                from match_players where $1::text is null group by who`
         }
       ), wins as (
         select who, count(*) as wins from match_players where won group by who
       )
       select l.name, l.color, l.avatar, t.matches::int, coalesce(w.wins, 0)::int as wins, t.points::int, t.words::int, t.misses::int
       from totals t join latest l using (who) left join wins w using (who)
       order by t.points desc, t.words desc, l.name limit 50`,
      [theme ?? null],
    );
    return rows;
  }

  /** Histórico é secundário: uma falha aqui não pode derrubar a partida. */
  private async quietly(work: Promise<unknown>) {
    try {
      await work;
    } catch (err) {
      this.log.error(err instanceof Error ? err.message : String(err));
    }
  }
}

/** "Ana", "ana" e "Aná" são a mesma pessoa no ranking. */
function identity(name: string): string {
  return plain(name) || name.trim().toLowerCase();
}
