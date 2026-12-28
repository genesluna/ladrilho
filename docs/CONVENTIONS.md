# Convenções

O estilo do código que já existe, para o seu ficar igual a ele. As que mais quebram coisas quando esquecidas (`Room`
pura, o contrato nos dois lados, imports com `.ts`) estão no [AGENTS.md](../AGENTS.md#convenções).

## Formatação

Quem formata é o Prettier: `pnpm format` arruma tudo, e o CI reprova o que ficou de fora. Os poucos ajustes estão em
`.prettierrc.json`. Os `.md` não passam por ele: a quebra das linhas e as tabelas são feitas à mão. O Rust tem o rustfmt:
`pnpm cargo fmt`.

A cada commit, o Husky chama o lint-staged, que formata só os arquivos daquele commit. O gancho é instalado pelo
`pnpm install`. Tipos e testes ficam para o CI: no commit, eles só fariam esperar. Se ele recusar o commit, nada se
perde: ou o arquivo tem erro de sintaxe, ou só parte dele foi escolhida e a formatação esbarra no resto. Nesse caso, rode
`pnpm format` e escolha de novo.

## Linter

`pnpm lint` roda o Oxlint em tudo, e o CI reprova qualquer achado. Ele pega o que os tipos não pegam: promessa esquecida,
hook do React fora do lugar ou com dependência faltando, e os mesmos code smells do quality gate, que ali só olha o que o
PR mudou. As regras, e o motivo de cada uma desligada, estão em `oxlint.config.ts`.

No Rust, o linter é o clippy (`pnpm cargo clippy --all-targets`), com o mesmo limite de complexidade por função, em `clippy.toml`. No
CI, qualquer aviso dele reprova.

Achado se conserta no código. Se a regra não serve para o projeto, desligue-a lá, com o motivo, e não linha a linha.

## Idioma

| O quê | Idioma |
| --- | --- |
| Código, colunas do banco, nomes de arquivo | inglês |
| Comentários, textos de tela, mensagens de erro e de log | português |
| Nomes dos testes, commits, PRs e documentação | português |
| O que a pessoa vê no endereço ou é nome próprio do jogo | português, sem acento: `?mesa=`, `/api/ranking?tema=`, `historiabr`, `inteira` |

O comentário é curto e explica o porquê, não o que a linha faz.

## Nomes

| O quê | Como | Exemplo |
| --- | --- | --- |
| Arquivo com um componente React ou uma classe principal | PascalCase | `Lobby.tsx`, `BoardModel.ts` |
| Outros módulos | uma palavra, minúscula | `store.ts`, `scenery.ts`, `props.tsx` |
| Módulos em Rust | uma palavra, minúscula | `room.rs`, `table.rs` |
| Testes em TypeScript | `test/<assunto>.test.ts` | `test/store.test.ts` |
| Testes em Rust | ao lado do módulo; em arquivo próprio se forem muitos | `room/tests/game.rs` |
| Tipos, classes e componentes | PascalCase, sem prefixo | `Verdict`, `RoomDeps` |
| O que o servidor envia de uma entidade | sufixo `View` | `RoomView`, `WordView` |
| Funções e variáveis | camelCase em TypeScript, snake_case em Rust, um verbo curto | `openPage`, `turn_page` |
| Constantes de ajuste, no topo do arquivo | MAIÚSCULAS | `VOTE_MS`, `TINY_COST` |
| Tabelas e colunas | snake_case, tabela no plural | `match_players`, `last_used_at` |
| Classes e variáveis de CSS | kebab-case | `.icon-btn`, `--ink-2` |
| Chaves do armazenamento do navegador | `ladrilho.<nome>` | `ladrilho.cor` |
| Branches | assunto em poucas palavras, com hífen | `cenario-sorteado` |

Cor, bicho, casa e palavra trafegam como número. O texto deles fica só em `packages/shared`.

## Datas e tempo

A regra que evita bugs: **o servidor nunca envia uma hora, só durações.** O relógio de cada pessoa pode estar errado.

- **No protocolo**, tempo é duração em milissegundos: `elapsed` (quanto já passou) e `ms` (quanto falta). O cliente a
  converte na hora em que chega, com o próprio relógio: `since: Date.now() - elapsed`.
- **No código**, milissegundos, com a conta à vista: `5 * 60_000`. Se a unidade for outra ou houver dúvida, ela vai no
  nome (`VOTE_MS`, `REST_DAYS`) ou no comentário. A cena e o som usam segundos, como o three.js e o Web Audio.
- **No banco**, instante é `timestamptz`, com o sufixo `_at` e a hora do próprio Postgres (`now()`). Duração é inteiro
  com a unidade no nome: `elapsed_ms`.
- **Diferença entre instantes do banco** se calcula no SQL, como em `Db::seen`, para não misturar relógios.
- **Em `Room`**, a hora chega por argumento (`now`), que os testes escolhem, nunca do relógio.
- **Para medir intervalos curtos** na tela, `performance.now()`, que não anda para trás se o relógio for acertado.
- **Na tela**, duração passa por `clock()`, em `Play.tsx`, e número por `toLocaleString('pt-BR')`. O jogo não mostra
  datas hoje; se vier a mostrar, use `Intl.DateTimeFormat('pt-BR')` no cliente, que conhece o fuso de quem lê.
- **Em documento ou nome de arquivo**, `AAAA-MM-DD`.

## Tipos

- Forma de mensagem ou constante usada dos dois lados mora em `packages/shared`, com o espelho em `contract.rs`.
- Em TypeScript, alternativas são união de textos ou lista `as const`, não `enum`. Em Rust, são `enum`.
- Mensagens e efeitos são uniões com o tipo em `t`.
- O que vem de fora (rede, armazenamento, arquivo) é suspeito mesmo quando tem tipo: valide antes de usar.
- `localStorage` e `sessionStorage` só por `game/kept.ts`: com os dados do site bloqueados, usá-los direto derruba o jogo.

## Testes

- O nome é uma frase que diz a regra: `aceita palpite errado sem avisar ninguém` ou, em Rust,
  `aceita_palpite_errado_sem_avisar_ninguem`. Quem lê a lista entende o jogo.
- Teste o comportamento pela porta da frente: `room.handle(...)` e os efeitos que saem, `apply(...)` e o estado.
- Tempo e acaso são controlados: `vi.useFakeTimers()` no cliente; no servidor, `start_paused` do tokio, a hora e a semente que
  `Room` recebe.
- O banco dos testes do servidor é um Postgres de verdade, criado para cada teste, com as migrações, sem simulação.
- Correção de bug vem com o teste que falhava antes dela.
- A cena 3D se confere por foto, com os roteiros de `e2e/`.
- Cobertura não é meta: escreva o teste que pegaria um bug real.
