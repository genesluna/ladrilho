import { mkdirSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import pg from 'pg';

export const DB = Symbol('DB');

/** O mínimo que usamos de um cliente Postgres. */
export interface Db {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

/** `origin`: 'arquivo' acompanha words/*.txt; 'manual' nunca é sobrescrita pela carga. */
const MIGRATIONS = [
  `create table words (
     id serial primary key,
     theme text not null,
     answer text not null,
     grid text not null,
     clue text not null,

     origin text not null default 'manual' check (origin in ('arquivo', 'manual')),
     active boolean not null default true,
     last_used_at timestamptz,
     unique (theme, grid)
   );
   create index words_pick on words (theme, last_used_at nulls first) where active;
   create table matches (
     id serial primary key,
     room text not null,
     theme text not null,
     size text not null,
     elapsed_ms integer not null,
     finished_at timestamptz not null default now()
   );
   create table match_players (
     match_id integer not null references matches on delete cascade,
     who text not null,
     name text not null,
     color integer not null,
     score integer not null,
     words integer not null,
     assists integer not null,
     misses integer not null,
     won boolean not null
   );
   create index match_players_who on match_players (who);
   create table match_topics (
     match_id integer not null references matches on delete cascade,
     who text not null,
     theme text not null,
     points integer not null,
     words integer not null,
     misses integer not null
   );
   create index match_topics_theme on match_topics (theme, who);`,
  `alter table match_players add column avatar integer not null default 0;
   alter table matches rename column size to pages;`,
  `alter table words add column level smallint not null default 2;
   alter table matches add column level smallint not null default 2;`,
  `alter table words drop constraint words_theme_grid_key;
   alter table words add constraint words_theme_grid_clue_key unique (theme, grid, clue);
   create index words_grid on words (grid);
   alter table words add column clue_used_at timestamptz;
   update words set clue_used_at = last_used_at;`,
  `create table if not exists seen_clues (
     person text not null,
     grid text not null,
     clue text not null,
     seen_at timestamptz not null default now(),
     primary key (person, grid, clue)
   );`,
  `create table if not exists clue_votes (
     person text not null,
     grid text not null,
     clue text not null,
     rating text not null,
     themes text not null,
     voted_at timestamptz not null default now(),
     primary key (person, grid, clue)
   );
   create table if not exists opened_clues (
     grid text not null,
     clue text not null,
     times integer not null default 1,
     opened_at timestamptz not null default now(),
     primary key (grid, clue)
   );`,
];

export async function migrate(db: Db) {
  await db.query(
    'create table if not exists migrations (id integer primary key, at timestamptz not null default now())',
  );
  const { rows } = await db.query<{ id: number }>('select id from migrations');
  const done = new Set(rows.map((r) => r.id));
  for (const [id, sql] of MIGRATIONS.entries()) {
    if (done.has(id)) continue;
    for (const part of sql.split(/;\s*\n?/).filter((s) => s.trim())) await db.query(part);
    await db.query('insert into migrations (id) values ($1)', [id]);
  }
}

/** Postgres de verdade via DATABASE_URL; sem ela, um Postgres embutido só para desenvolver. */
export async function connect(): Promise<Db> {
  const log = new Logger('Postgres');
  const url = process.env.DATABASE_URL;
  let db: Db;
  if (url) {
    const pool = new pg.Pool({ connectionString: url, max: 5 });
    pool.on('error', (err) => log.error(err.message));
    db = pool as Db;
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('Defina DATABASE_URL para rodar em produção.');
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    mkdirSync('.data', { recursive: true });
    db = new PGlite('.data/pg') as Db;
    log.warn('Sem DATABASE_URL: usando o Postgres embutido em .data/pg');
  }
  await migrate(db);
  return db;
}
