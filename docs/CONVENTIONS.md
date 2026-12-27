# Convenções

O estilo do código que já existe, para o seu ficar igual a ele. As que mais quebram coisas quando esquecidas (`@Inject`
explícito, imports com `.ts`, `Room` pura) estão no [AGENTS.md](../AGENTS.md#convenções).

## Formatação

Quem formata é o Prettier: `pnpm format` arruma tudo, e o CI reprova o que ficou de fora. Os poucos ajustes estão em
`.prettierrc.json`. Os `.md` não passam por ele: a quebra das linhas e as tabelas são feitas à mão.

A cada commit, o Husky chama o lint-staged, que formata só os arquivos daquele commit. O gancho é instalado pelo
`pnpm install`. Tipos e testes ficam para o CI: no commit, eles só fariam esperar. Se ele recusar o commit, nada se
perde: ou o arquivo tem erro de sintaxe, ou só parte dele foi escolhida e a formatação esbarra no resto. Nesse caso, rode
`pnpm format` e escolha de novo.

## Linter

`pnpm lint` roda o Oxlint em tudo, e o CI reprova qualquer achado. Ele pega o que os tipos não pegam: promessa esquecida,
hook do React fora do lugar ou com dependência faltando, e os mesmos code smells do quality gate, que ali só olha o que o
PR mudou. As regras, e o motivo de cada uma desligada, estão em `oxlint.config.ts`.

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
| Peças do NestJS | `<nome>.<papel>.ts` | `rooms.service.ts`, `game.gateway.ts` |
| Testes | `test/<assunto>.test.ts` | `test/room.test.ts` |
| Tipos, classes e componentes | PascalCase, sem prefixo | `Verdict`, `RoomDeps` |
| O que o servidor envia de uma entidade | sufixo `View` | `RoomView`, `WordView` |
| Funções e variáveis | camelCase, um verbo curto | `openPage`, `turnPage` |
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
- **Diferença entre instantes do banco** se calcula no SQL, como em `WordsService.deal`, para não misturar relógios.
- **Em `Room`**, a hora vem de `this.now()`, que os testes trocam, nunca de `Date.now()` direto.
- **Para medir intervalos curtos** na tela, `performance.now()`, que não anda para trás se o relógio for acertado.
- **Na tela**, duração passa por `clock()`, em `Play.tsx`, e número por `toLocaleString('pt-BR')`. O jogo não mostra
  datas hoje; se vier a mostrar, use `Intl.DateTimeFormat('pt-BR')` no cliente, que conhece o fuso de quem lê.
- **Em documento ou nome de arquivo**, `AAAA-MM-DD`.

## Tipos

- Forma de mensagem ou constante usada dos dois lados mora em `packages/shared`, uma vez só.
- Alternativas são união de textos ou lista `as const`, não `enum`.
- Mensagens e efeitos são uniões com o tipo em `t`.
- O que vem de fora (rede, armazenamento, arquivo) é suspeito mesmo quando tem tipo: valide antes de usar.
- `localStorage` e `sessionStorage` só por `game/kept.ts`: com os dados do site bloqueados, usá-los direto derruba o jogo.

## Testes

- O nome é uma frase que diz a regra: `aceita palpite errado sem avisar ninguém`. Quem lê a lista entende o jogo.
- Teste o comportamento pela porta da frente: `room.handle(...)` e as mensagens enviadas, `apply(...)` e o estado.
- Tempo e acaso são controlados: `vi.useFakeTimers()` e as dependências `now` e `rnd` de `RoomDeps`.
- O banco dos testes é um pglite em memória, com as migrações de verdade, sem simulação.
- Correção de bug vem com o teste que falhava antes dela.
- A cena 3D se confere por foto, com os roteiros de `e2e/`.
- Cobertura não é meta: escreva o teste que pegaria um bug real.
