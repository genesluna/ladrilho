import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Deal } from '@ladrilho/engine';
import { CRAFT_THEMES, plain, type RankRow, type ThemeId } from '@ladrilho/shared';
import { DB, type Db } from '../db/db.ts';
import type { MatchRecord } from '../game/room.ts';
import { readWords, type Entry } from './files.ts';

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
      const cols = [list.map((e) => e.answer), list.map((e) => e.grid), list.map((e) => e.clue)];
      await this.db.query(
        `insert into words (theme, answer, grid, clue, origin)
         select $1, a, g, c, 'arquivo' from unnest($2::text[], $3::text[], $4::text[]) as t(a, g, c)
         on conflict (theme, grid) do update set answer = excluded.answer, clue = excluded.clue, active = true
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
   * Candidatas para uma partida, começando pelas que não aparecem há mais tempo.
   * As do tema têm preferência na grade; as demais completam os vãos. A Mistura
   * leva um terço de palavras do ofício.
   */
  async deal(theme: ThemeId): Promise<Deal> {
    const [main, filler] = await Promise.all([
      theme === 'mistura'
        ? Promise.all([this.pick(`not (theme = any($2)) and theme <> 'curtas'`, 160, CRAFT_THEMES), this.pick('theme = any($2)', 80, CRAFT_THEMES)]).then((x) => x.flat())
        : this.pick('theme = $2', 240, theme),
      this.pick('theme <> $2 and length(grid) <= 6', 600, theme),
    ]);
    return { main, filler };
  }

  private async pick(where: string, limit: number, arg: unknown): Promise<Entry[]> {
    const { rows } = await this.db.query<Entry>(
      `select answer, grid, clue, theme from words
       where active and ${where} order by last_used_at nulls first, random() limit $1`,
      [limit, arg],
    );
    return rows;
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
        `with m as (insert into matches (room, theme, size, elapsed_ms) values ($1, $2, $3, $4) returning id),
         t as (insert into match_topics (match_id, who, theme, points, words, misses)
               select m.id, x.* from m, unnest($13::text[], $14::text[], $15::int[], $16::int[], $17::int[]) as x)
         insert into match_players (match_id, who, name, color, score, words, assists, misses, won)
         select m.id, p.* from m, unnest($5::text[], $6::text[], $7::int[], $8::int[], $9::int[], $10::int[], $11::int[], $12::boolean[]) as p`,
        [
          m.room, m.theme, m.size, Math.round(m.elapsed),
          col(people, 'who'), col(people, 'name'), col(people, 'color'), col(people, 'score'), col(people, 'words'), col(people, 'assists'), col(people, 'misses'), col(people, 'won'),
          col(topics, 'who'), col(topics, 'theme'), col(topics, 'points'), col(topics, 'words'), col(topics, 'misses'),
        ],
      ),
    );
  }

  /** Acumulado de todas as partidas, geral ou só com as palavras de um tema. */
  async ranking(theme?: string): Promise<RankRow[]> {
    const { rows } = await this.db.query<RankRow>(
      `with latest as (
         select distinct on (who) who, name, color from match_players order by who, match_id desc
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
       select l.name, l.color, t.matches::int, coalesce(w.wins, 0)::int as wins, t.points::int, t.words::int, t.misses::int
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
