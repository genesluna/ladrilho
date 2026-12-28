//! O Postgres: migrações e consultas.
use std::collections::BTreeMap;
use std::error;

use deadpool_postgres::{Manager, Pool};
use tokio_postgres::NoTls;

use crate::contract::{RankRow, ThemeId, plain};
use crate::room::{MatchRecord, Used};
use crate::words::files::Entry;
use crate::words::{Clue, Seen};

pub type Error = Box<dyn error::Error + Send + Sync>;

/// A posição é o identificador gravado no banco: só acrescente ao fim.
const MIGRATIONS: &[&str] = &[
    "create table words (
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
   create index match_topics_theme on match_topics (theme, who);",
    "alter table match_players add column avatar integer not null default 0;
   alter table matches rename column size to pages;",
    "alter table words add column level smallint not null default 2;
   alter table matches add column level smallint not null default 2;",
    "alter table words drop constraint words_theme_grid_key;
   alter table words add constraint words_theme_grid_clue_key unique (theme, grid, clue);
   create index words_grid on words (grid);
   alter table words add column clue_used_at timestamptz;
   update words set clue_used_at = last_used_at;",
    "create table if not exists seen_clues (
     person text not null,
     grid text not null,
     clue text not null,
     seen_at timestamptz not null default now(),
     primary key (person, grid, clue)
   );",
    "create table if not exists clue_votes (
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
   );",
];

/// Uma dica que travou uma mesa ou recebeu voto ruim.
#[derive(Debug, PartialEq)]
pub struct Review {
    /// Os temas dos arquivos em que ela está.
    pub themes: Vec<String>,
    pub answer: String,
    pub clue: String,
    /// Quantas mesas pediram a resposta.
    pub opened: i32,
    /// Em quantos navegadores ela apareceu: dois votos ruins pesam mais em três que em trinta.
    pub seen: i32,
    /// Em cada opinião, quantos votos vieram de mesas com cada pedido de temas, como `dev+qa`.
    pub votes: BTreeMap<String, BTreeMap<String, u32>>,
}

#[derive(Clone)]
pub struct Db {
    pool: Pool,
}

impl Db {
    pub async fn connect(url: &str) -> Result<Self, Error> {
        let db = Self::lazy(url)?;
        db.migrate().await?;
        Ok(db)
    }

    /// Só conecta na primeira consulta.
    pub fn lazy(url: &str) -> Result<Self, Error> {
        let pool = Pool::builder(Manager::new(url.parse()?, NoTls)).max_size(5).build()?;
        Ok(Db { pool })
    }

    async fn migrate(&self) -> Result<(), Error> {
        let db = self.pool.get().await?;
        db.batch_execute(
            "create table if not exists migrations (id integer primary key, at timestamptz not null default now())",
        )
        .await?;
        let done: Vec<i32> = db.query("select id from migrations", &[]).await?.iter().map(|r| r.get(0)).collect();
        for (id, sql) in (0_i32..).zip(MIGRATIONS).filter(|(id, _)| !done.contains(id)) {
            db.batch_execute(sql).await?;
            db.execute("insert into migrations (id) values ($1)", &[&id]).await?;
        }
        Ok(())
    }

    /// Alinha um tema com o arquivo dele, sem tocar no que foi editado à mão no Postgres.
    pub async fn seed(&self, theme: &str, list: &[Entry]) -> Result<(), Error> {
        const BY_HAND: &str = "(select grid from words where theme = $1 and origin = 'manual')";
        let grids: Vec<&str> = list.iter().map(|e| e.grid.as_str()).collect();
        let clues: Vec<&str> = list.iter().map(|e| e.clue.as_str()).collect();
        let answers: Vec<&str> = list.iter().map(|e| e.answer.as_str()).collect();
        let levels: Vec<i32> = list.iter().map(|e| e.level.into()).collect();
        let db = self.pool.get().await?;
        db.execute(
            &format!(
                "insert into words (theme, grid, clue, answer, level, origin)
                 select distinct on (g, c) $1, g, c, a, l, 'arquivo' from unnest($2::text[], $3::text[], $4::text[], $5::int[]) as t(g, c, a, l)
                 where g not in {BY_HAND}
                 on conflict (theme, grid, clue) do update set answer = excluded.answer, level = excluded.level, active = true"
            ),
            &[&theme, &grids, &clues, &answers, &levels],
        )
        .await?;
        // Sai o que deixou o arquivo e o que alguém reescreveu à mão.
        db.execute(
            &format!(
                "update words w set active = false where theme = $1 and origin = 'arquivo' and active
                 and (grid in {BY_HAND} or not exists (select from unnest($2::text[], $3::text[]) as t(g, c) where g = w.grid and c = w.clue))"
            ),
            &[&theme, &grids, &clues],
        )
        .await?;
        Ok(())
    }

    pub async fn clues(&self) -> Result<Vec<Clue>, Error> {
        let rows = self
            .pool
            .get()
            .await?
            .query(
                "select answer, grid, clue, theme, level, extract(epoch from last_used_at)::float8, extract(epoch from clue_used_at)::float8
                 from words where active order by id",
                &[],
            )
            .await?;
        let clue = |r: &tokio_postgres::Row| Clue {
            answer: r.get(0),
            grid: r.get(1),
            clue: r.get(2),
            theme: r.get(3),
            level: r.get::<_, i16>(4) as u8,
            word_at: r.get(5),
            clue_at: r.get(6),
        };
        Ok(rows.iter().map(clue).collect())
    }

    /// O que alguma destas pessoas já viu, e há quantos dias.
    pub async fn seen(&self, people: &[String]) -> Result<Vec<Seen>, Error> {
        let rows = self
            .pool
            .get()
            .await?
            .query(
                "select grid, clue, (extract(epoch from now() - max(seen_at)) / 86400)::float8 from seen_clues
                 where person = any($1) group by grid, clue",
                &[&people],
            )
            .await?;
        Ok(rows.iter().map(|r| Seen { grid: r.get(0), clue: r.get(1), age: r.get(2) }).collect())
    }

    /// Marca o que estas pessoas viram: para elas, a palavra descansa em todos os temas, e a dica, onde estiver.
    pub async fn touch(&self, used: &[Used], people: &[String]) -> Result<(), Error> {
        let grids: Vec<&str> = used.iter().map(|u| u.grid.as_str()).collect();
        let clues: Vec<&str> = used.iter().map(|u| u.clue.as_str()).collect();
        let sql = "insert into seen_clues (person, grid, clue)
             select distinct p, t.grid, t.clue from unnest($1::text[]) as p, unnest($2::text[], $3::text[]) as t(grid, clue)
             on conflict (person, grid, clue) do update set seen_at = excluded.seen_at";
        self.pool.get().await?.execute(sql, &[&people, &grids, &clues]).await?;
        Ok(())
    }

    /// Um voto por pessoa e dica: votar de novo troca o anterior. Só o voto sem motivo não apaga um motivo já dado.
    pub async fn rate(&self, person: &str, word: &Used, themes: &[ThemeId], rating: &str) -> Result<(), Error> {
        let sql = "insert into clue_votes (person, grid, clue, themes, rating) values ($1, $2, $3, $4, $5)
             on conflict (person, grid, clue) do update set rating = excluded.rating, themes = excluded.themes, voted_at = excluded.voted_at
             where excluded.rating <> 'ruim' or clue_votes.rating in ('boa', 'ruim')";
        self.pool.get().await?.execute(sql, &[&person, &word.grid, &word.clue, &themes.join("+"), &rating]).await?;
        Ok(())
    }

    /// Uma mesa travou nesta dica e pediu a resposta. Só conta: uma linha por vez, e abrir palavras em laço encheria o banco.
    pub async fn opened(&self, word: &Used) -> Result<(), Error> {
        let sql = "insert into opened_clues (grid, clue) values ($1, $2)
             on conflict (grid, clue) do update set times = opened_clues.times + 1, opened_at = excluded.opened_at";
        self.pool.get().await?.execute(sql, &[&word.grid, &word.clue]).await?;
        Ok(())
    }

    /// As dicas a rever, das piores para as melhores. A que saiu do arquivo ou foi reescrita não entra.
    pub async fn to_review(&self) -> Result<Vec<Review>, Error> {
        let sql =
            "with asked as (select grid, clue, rating, themes, count(*)::int as n from clue_votes group by grid, clue, rating, themes),
                  votes as (select grid, clue, rating, jsonb_object_agg(themes, n) as themes, sum(n) as n from asked
                            group by grid, clue, rating),
                  tally as (select grid, clue, jsonb_object_agg(rating, themes) as votes,
                                   coalesce(sum(n) filter (where rating <> 'boa'), 0)::int as bad from votes group by grid, clue),
                  views as (select grid, clue, count(*)::int as n from seen_clues group by grid, clue)
             select array_agg(w.theme order by w.theme), min(w.answer), w.clue, coalesce(s.times, 0) as opened,
                    coalesce(t.votes, '{}')::text, coalesce(v.n, 0) as seen
             from words w left join tally t on t.grid = w.grid and t.clue = w.clue
                          left join opened_clues s on s.grid = w.grid and s.clue = w.clue
                          left join views v on v.grid = w.grid and v.clue = w.clue
             where w.active and (t.bad > 0 or s.times > 0)
             group by w.grid, w.clue, t.votes, t.bad, s.times, v.n
             order by coalesce(s.times, 0) + coalesce(t.bad, 0) desc, opened desc, w.clue";
        let rows = self.pool.get().await?.query(sql, &[]).await?;
        let review = |r: &tokio_postgres::Row| {
            let votes = serde_json::from_str(r.get(4))?;
            Ok(Review { themes: r.get(0), answer: r.get(1), clue: r.get(2), opened: r.get(3), seen: r.get(5), votes })
        };
        rows.iter().map(review).collect()
    }

    pub async fn record(&self, m: &MatchRecord) -> Result<(), Error> {
        // Vitória só conta contra alguém; empate no topo vale para os dois.
        let top = m.players.iter().map(|p| p.score).max().unwrap_or_default();
        let who: Vec<String> = m.players.iter().map(|p| identity(&p.name)).collect();
        let name: Vec<&str> = m.players.iter().map(|p| p.name.as_str()).collect();
        let won: Vec<bool> = m.players.iter().map(|p| m.players.len() > 1 && top > 0 && p.score == top).collect();
        let col =
            |what: fn(&crate::room::Record) -> usize| m.players.iter().map(|p| what(p) as i32).collect::<Vec<i32>>();
        let topics: Vec<_> =
            m.players.iter().zip(&who).flat_map(|(p, who)| p.topics.iter().map(move |t| (who, t))).collect();
        let topic = |what: fn(&crate::room::Topic) -> usize| {
            topics.iter().map(|(_, (_, t))| what(t) as i32).collect::<Vec<i32>>()
        };
        let topic_who: Vec<&str> = topics.iter().map(|(who, _)| who.as_str()).collect();
        let topic_theme: Vec<&str> = topics.iter().map(|(_, (theme, _))| theme.as_str()).collect();
        let pages: Vec<&str> = m.pages.iter().map(|p| p.id()).collect();
        let sql = "with m as (insert into matches (room, theme, pages, elapsed_ms, level) values ($1, $2, $3, $4, $19) returning id),
             t as (insert into match_topics (match_id, who, theme, points, words, misses)
                   select m.id, x.* from m, unnest($14::text[], $15::text[], $16::int[], $17::int[], $18::int[]) as x)
             insert into match_players (match_id, who, name, color, avatar, score, words, assists, misses, won)
             select m.id, p.* from m, unnest($5::text[], $6::text[], $7::int[], $8::int[], $9::int[], $10::int[], $11::int[], $12::int[], $13::boolean[]) as p";
        self.pool
            .get()
            .await?
            .execute(
                sql,
                &[
                    &m.room,
                    &m.themes.join("+"),
                    &pages.join("+"),
                    &i32::try_from(m.elapsed)?,
                    &who,
                    &name,
                    &col(|p| p.color),
                    &col(|p| p.avatar),
                    &col(|p| p.score),
                    &col(|p| p.words),
                    &col(|p| p.assists),
                    &col(|p| p.misses),
                    &won,
                    &topic_who,
                    &topic_theme,
                    &topic(|t| t.points),
                    &topic(|t| t.words),
                    &topic(|t| t.misses),
                    &i16::from(m.level),
                ],
            )
            .await?;
        Ok(())
    }

    /// Acumulado de todas as partidas, geral ou só com as palavras de um tema.
    pub async fn ranking(&self, theme: Option<ThemeId>) -> Result<Vec<RankRow>, Error> {
        let totals = if theme.is_some() {
            "select t.who, count(distinct t.match_id) as matches, sum(t.points) as points, sum(t.words) as words, sum(t.misses) as misses
             from match_topics t where t.theme = $1 group by t.who"
        } else {
            "select who, count(*) as matches, sum(score) as points, sum(words) as words, sum(misses) as misses
             from match_players where $1::text is null group by who"
        };
        let sql = format!(
            "with latest as (
               select distinct on (who) who, name, color, avatar from match_players order by who, match_id desc
             ), totals as ({totals}), wins as (
               select who, count(*) as wins from match_players where won group by who
             )
             select l.name, l.color, l.avatar, t.matches::int, coalesce(w.wins, 0)::int as wins, t.points::int, t.words::int, t.misses::int
             from totals t join latest l using (who) left join wins w using (who)
             order by t.points desc, t.words desc, l.name limit 50"
        );
        let rows = self.pool.get().await?.query(&sql, &[&theme]).await?;
        let row = |r: &tokio_postgres::Row| RankRow {
            name: r.get(0),
            color: r.get(1),
            avatar: r.get(2),
            matches: r.get(3),
            wins: r.get(4),
            points: r.get(5),
            words: r.get(6),
            misses: r.get(7),
        };
        Ok(rows.iter().map(row).collect())
    }
}

/// "Ana", "ana" e "Aná" são a mesma pessoa no ranking.
fn identity(name: &str) -> String {
    let bare = plain(name);
    if bare.is_empty() { name.trim().to_lowercase() } else { bare }
}

#[cfg(test)]
pub mod testing;

#[cfg(test)]
mod tests {
    use super::*;

    /// A assinatura (FNV-1a) de cada migração, sem contar os espaços. A nova acrescenta a sua ao fim; as outras não mudam.
    const SIGNED: &[u64] = &[
        0x598783f8909115bf,
        0xf3b288c2038b01f3,
        0xdb019261caff237b,
        0xfe3ee7538b75172c,
        0x6a8bf3454e56b3b1,
        0xcb93188b86d6249d,
    ];

    #[test]
    fn migracao_publicada_nao_muda_porque_os_bancos_ja_a_aplicaram() {
        let byte = |hash: u64, b: &u8| (hash ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3);
        let sign = |sql: &&str| {
            let tight = sql.split_whitespace().collect::<Vec<_>>().join(" ");
            tight.as_bytes().iter().fold(0xcbf2_9ce4_8422_2325, byte)
        };
        assert_eq!(MIGRATIONS.iter().map(sign).collect::<Vec<_>>(), SIGNED);
    }
}
