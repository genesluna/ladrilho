# Banco de dados

Postgres 17: o do `compose.yaml` em produção e, no desenvolvimento, um só do `pnpm dev`, em `apps/server-rust/compose.yaml`. Não
há ORM: o SQL das tabelas e das consultas fica em `apps/server-rust/src/db.rs`.

O banco guarda **as palavras, o que cada navegador já viu, o que se achou das dicas e o histórico das partidas terminadas**. Mesas, jogadores e partidas em andamento ficam na
memória do servidor.

## Tabelas

```mermaid
erDiagram
    matches ||--o{ match_players : "quem jogou"
    matches ||--o{ match_topics : "desempenho por tema"

    words {
        serial id PK
        text theme
        text answer
        text grid
        text clue
        text origin
        boolean active
        smallint level
        timestamptz last_used_at
        timestamptz clue_used_at
    }
    seen_clues {
        text person PK
        text grid PK
        text clue PK
        timestamptz seen_at
    }
    clue_votes {
        text person PK
        text grid PK
        text clue PK
        text rating
        text themes
        timestamptz voted_at
    }
    opened_clues {
        text grid PK
        text clue PK
        integer times
        timestamptz opened_at
    }
    matches {
        serial id PK
        text room
        text theme
        text pages
        smallint level
        integer elapsed_ms
        timestamptz finished_at
    }
    match_players {
        integer match_id FK
        text who
        text name
        integer color
        integer avatar
        integer score
        integer words
        integer assists
        integer misses
        boolean won
    }
    match_topics {
        integer match_id FK
        text who
        text theme
        integer points
        integer words
        integer misses
    }
```

A tabela `migrations` guarda o número das migrações já aplicadas. Apagar uma partida apaga também as linhas dela em
`match_players` e `match_topics`.

### O que o nome da coluna não conta

| Coluna | O que saber |
| --- | --- |
| `words.answer` e `words.grid` | a mesma resposta como se escreve (`Açaí`) e como vai à grade (`ACAI`) |
| `words.origin` | `arquivo` acompanha `words/*.txt`; `manual` nunca é sobrescrita pela carga |
| `words.active` | `false` tira a linha do sorteio. É o que acontece com o que saiu do arquivo |
| `words.last_used_at` e `clue_used_at` | históricos: a última saída da palavra e da dica em qualquer mesa, antes de existir `seen_clues`. Ninguém mais os grava; o sorteio os lê até completarem 60 dias |
| `seen_clues.person` | código aleatório que cada navegador cria e guarda. Não diz quem é a pessoa nem se liga ao ranking: não o envie a outros nem o registre em log |
| `seen_clues.seen_at` | última vez que essa pessoa viu esta dica. A palavra conta como vista com qualquer uma |
| `clue_votes.person` | o mesmo código de `seen_clues`, com os mesmos cuidados |
| `clue_votes.rating` | um de `RATINGS`, em `packages/shared`. `ruim` é o voto sem motivo |
| `clue_votes.themes` | os temas que a mesa pediu, unidos por `+`, e não o da palavra |
| `opened_clues.times` | quantas mesas pediram a resposta, sem dizer quem. É um contador, e não uma linha por vez, para a tabela não crescer sem fim |
| `matches.theme` e `matches.pages` | listas unidas por `+`: `dev+qa`, `inteira+dividida` |
| `match_players.who` | o nome sem acento e em maiúsculas. É o que identifica a pessoa no ranking |
| `match_players.color` e `avatar` | posição em `GLAZES` e em `ANIMALS` |
| `match_topics.theme` | o tema da palavra, que pode não ser um dos pedidos. Inclui `curtas`, que não aparece no ranking |

- `words` é única por tema, `grid` e dica: a mesma resposta pode estar em vários temas e ter várias dicas.
- `seen_clues`, `clue_votes` e `opened_clues` guardam o texto da resposta e da dica, sem chave estrangeira: a mesma dica
  pode estar em vários temas, e reescrevê-la no arquivo não apaga que a palavra já foi vista.
- Os temas não têm tabela. Eles são os de `THEMES`, em `packages/shared`.
- `match_topics` e `match_players` se relacionam por `match_id` e `who`, sem chave estrangeira. Duas pessoas com o mesmo
  nome na mesma partida têm o mesmo `who`, e por isso esse par não é único.

## Migrações

Elas ficam na lista `MIGRATIONS`, em `db.rs`, e rodam sozinhas quando o servidor sobe. Para mudar o banco, **acrescente
um item ao fim da lista**. Nunca edite, remova ou reordene um que já existe: a posição é o identificador gravado no
banco.

- **Só acrescente.** Durante o deploy, a versão antiga e a nova usam o mesmo banco por alguns segundos, e a antiga
  continua se a nova falhar. Coluna nova precisa de `default` ou aceitar nulo; apagar ou renomear fica para um deploy
  seguinte.
- **Cada migração vale inteira ou não vale.** O Postgres roda os comandos dela juntos, e uma falha no meio desfaz todos. A
  exceção é a queda entre a migração e a anotação do número dela: por isso, onde der, use `if not exists`.
- **Só em `db.rs`.** A lista do servidor antigo, em `apps/nest-server/src/db/db.ts`, parou nas seis primeiras, e um teste
  confere que as duas começam iguais: os bancos que ele criou já as têm aplicadas.

Cada teste de banco cria um Postgres vazio e aplica todas elas. Para experimentar numa cópia local, rode `pnpm dev`;
`docker compose -f apps/server-rust/compose.yaml down -v` recomeça do zero.

## Consultas

- Valores sempre por parâmetro (`$1`), nunca colados no texto.
- Listas vão numa consulta só, com `unnest`, em vez de uma por linha.
- Gravar o histórico é secundário: passa por `quietly`, em `words/mod.rs`, que registra a falha e deixa a partida seguir.
