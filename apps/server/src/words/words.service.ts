import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Deal } from '@ladrilho/engine';
import { CRAFT_THEMES, LEVEL_DEFAULT, plain, type Level, type RankRow, type ThemeId } from '@ladrilho/shared';
import { DB, type Db } from '../db/db.ts';
import type { MatchRecord } from '../game/room.ts';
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

/** Até este tamanho uma palavra pode voltar em toda partida. */
const SHORT = 5;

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
      const cols = [list.map((e) => e.answer), list.map((e) => e.grid), list.map((e) => e.clue), list.map((e) => e.level)];
      await this.db.query(
        `insert into words (theme, answer, grid, clue, level, origin)
         select distinct on (g) $1, a, g, c, l, 'arquivo' from unnest($2::text[], $3::text[], $4::text[], $5::int[]) as t(a, g, c, l)
         on conflict (theme, grid) do update set answer = excluded.answer, clue = excluded.clue, level = excluded.level, active = true
         where words.origin = 'arquivo'`,
        [theme, ...cols],
      );
      await this.db.query(
        `update words set active = false where theme = $1 and origin = 'arquivo' and active and not (grid = any($2::text[]))`,
        [theme, cols[1]],
      );
    }
    const { rows } = await this.db.query<{ n: number }>('select count(*)::int as n from words where active');
    return rows[0].n;
  }

  /**
   * Candidatas para uma partida: as dos temas escolhidos têm preferência na grade, as
   * demais fecham os cruzamentos. A Mistura leva um terço de palavras do ofício.
   *
   * Só as longas descansam depois de sair. As curtas ficam sempre à disposição: são
   * poucas, toda grade depende delas, e sem elas nenhuma fecha.
   */
  async deal(themes: ThemeId[], level: Level = LEVEL_DEFAULT): Promise<Deal> {
    const { rows } = await this.db.query<Entry & { recent: boolean }>(
      `select answer, grid, clue, theme, level, coalesce(last_used_at > now() - interval '3 days', false) as recent
       from words where active order by random()`,
    );
    // Da mesma palavra em dois temas vale a primeira: que seja a de dica mais adequada ao nível.
    const fitting = rows
      .flatMap((e) => (FIT[level][e.level] === null ? [] : [{ ...e, fit: FIT[level][e.level]! }]))
      .sort((a, b) => b.fit - a.fit);
    const long = new Map<string, number>();
    for (const e of fitting) if (e.grid.length > SHORT) long.set(e.theme, (long.get(e.theme) ?? 0) + 1);
    const resting = new Map<string, number>();
    const awake = fitting.filter((e) => {
      if (!e.recent || e.grid.length <= SHORT) return true;
      const n = (resting.get(e.theme) ?? 0) + 1;
      resting.set(e.theme, n);
      return n > long.get(e.theme)! / 2; // quem joga muito não esvazia o tema
    });
    const craft = (e: Entry) => CRAFT_THEMES.includes(e.theme);
    let main: Entry[];
    if (themes.includes('mistura')) {
      const work = awake.filter(craft);
      main = [...work, ...awake.filter((e) => !craft(e) && e.theme !== 'curtas').slice(0, work.length * 2)];
    } else main = awake.filter((e) => (themes as string[]).includes(e.theme));
    const chosen = new Set(main);
    return { main, filler: awake.filter((e) => !chosen.has(e)) };
  }

  async touch(grids: string[]) {
    await this.quietly(this.db.query('update words set last_used_at = now() where grid = any($1::text[])', [grids]));
  }

  async record(m: MatchRecord) {
    // Vitória só conta contra alguém; empate no topo vale para os dois.
    const top = Math.max(...m.players.map((p) => p.score));
    const people = m.players.map((p) => ({ ...p, who: identity(p.name), won: m.players.length > 1 && top > 0 && p.score === top }));
    const topics = people.flatMap((p) => Object.entries(p.topics).map(([theme, t]) => ({ who: p.who, theme, ...t })));
    const col = <T, K extends keyof T>(list: T[], key: K) => list.map((x) => x[key]);
    await this.quietly(
      this.db.query(
        `with m as (insert into matches (room, theme, pages, elapsed_ms, level) values ($1, $2, $3, $4, $19) returning id),
         t as (insert into match_topics (match_id, who, theme, points, words, misses)
               select m.id, x.* from m, unnest($14::text[], $15::text[], $16::int[], $17::int[], $18::int[]) as x)
         insert into match_players (match_id, who, name, color, avatar, score, words, assists, misses, won)
         select m.id, p.* from m, unnest($5::text[], $6::text[], $7::int[], $8::int[], $9::int[], $10::int[], $11::int[], $12::int[], $13::boolean[]) as p`,
        [
          m.room, m.themes.join('+'), m.pages.join('+'), Math.round(m.elapsed),
          col(people, 'who'), col(people, 'name'), col(people, 'color'), col(people, 'avatar'), col(people, 'score'), col(people, 'words'), col(people, 'assists'), col(people, 'misses'), col(people, 'won'),
          col(topics, 'who'), col(topics, 'theme'), col(topics, 'points'), col(topics, 'words'), col(topics, 'misses'),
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
