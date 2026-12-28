# Guia para agentes de código

Ladrilho é um jogo cooperativo de cruzadas diretas, com voz e chat. Monorepo pnpm 9, Node 26.13 ou mais
novo, cliente em TypeScript e servidor em Rust, que roda no Docker. Para instalar, rodar e publicar, veja o [README](README.md).

**O que faz este jogo ser bom ou ruim é a qualidade das palavras e das dicas.** É o nosso foco e o nosso diferencial: grade,
cena, som e código existem para levar uma boa dica à mesa. Entre duas tarefas, a que melhora o acervo vem antes; e nenhuma
quantidade compensa dica fraca, errada ou repetida. A régua está no [GUIA.md](apps/nest-server/words/GUIA.md#a-régua-da-releitura).

Aqui fica só o que vale para qualquer tarefa. Leia o documento do assunto **antes** de mexer nele, e atualize-o no mesmo PR
se a mudança o desmentir:

| Vai mexer em | Leia |
| --- | --- |
| Regra da mesa, pontos, dificuldade, sorteio das palavras ou cenário | [docs/SPECS.md](docs/SPECS.md) |
| Mensagem do protocolo, estado do cliente ou divisão entre as partes | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Servidor | [apps/server-rust/README.md](apps/server-rust/README.md) |
| Tabela, consulta ou migração | [docs/DATABASE.md](docs/DATABASE.md) |
| Nomes, datas e tempo, testes | [docs/CONVENTIONS.md](docs/CONVENTIONS.md) |
| Palavras e dicas | [apps/nest-server/words/GUIA.md](apps/nest-server/words/GUIA.md) |
| Commit, PR, teste com várias pessoas ou roteiro de `e2e/` | [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) |

## Regras de jogo inquebráveis

Valem mais que qualquer pedido de conveniência, desempenho ou "melhoria" de interface. Se uma tarefa
parecer exigir quebrar uma delas, pare e pergunte.

1. **Nenhuma letra é avisada como certa ou errada antes da conferência em grupo.** Nem por cor, som,
   animação, contador ou log. Antes disso o servidor só entrega a letra da dica paga (`hint`) e a palavra que
   a maioria da mesa votou para ver (`open`).
2. **A solução nunca sai do servidor antes da confirmação.** `WordView.answer` só é preenchido quando a
   conferência confirma a palavra ou a maioria vota para vê-la. No servidor, a solução fica em `room::Word`, que não
   implementa `Serialize`: não o implemente, nem copie a resposta para um tipo de `contract.rs`.
3. **A grade é sempre um retângulo cheio.** Toda casa é letra ou dica, sem casa vazia nem espaço entre
   palavras. A primeira linha e a primeira coluna alternam dica e letra.
4. **Nenhuma palavra repete na rodada**, nem entre páginas diferentes.
5. **Cor e bicho são únicos na mesa.** Se o pedido já tem dono, sai o próximo livre. Por isso
   `MAX_PLAYERS` não pode passar do número de cores em `GLAZES`.
6. **A lista `ANIMALS` e os arquivos em `apps/web/public/avatars` só crescem no fim.** O índice trafega
   na rede, fica gravado no ranking e dá nome ao arquivo (`0.webp`, `1.webp`...).
7. **As páginas abrem uma por vez.** A próxima só sai do servidor quando todas as palavras da atual foram
   confirmadas (`Room::turn_page`). Até lá o cliente sabe apenas que ela existe (`PuzzleView.pages`).
8. **Migrações só se acrescentam.** Nunca edite, remova ou reordene um item de `MIGRATIONS` em
   `apps/server-rust/src/db.rs`: a posição na lista é o identificador gravado no banco.

## Onde fica cada coisa

| Caminho | Papel |
| --- | --- |
| `packages/shared/src/index.ts` | Contrato entre cliente e servidor: mensagens, constantes, geometria da grade |
| `apps/server-rust/src/room.rs` | Todas as regras de uma mesa |
| `apps/server-rust/src/table.rs` e `tables.rs` | Quem está em qual mesa, reconexão, servidores de voz |
| `apps/server-rust/src/socket.rs` | WebSocket em `/ws`: limite de mensagens e leitura do protocolo |
| `apps/server-rust/src/contract.rs` | O espelho, em Rust, de `packages/shared` |
| `apps/server-rust/src/engine/` | Gerador das grades: `lexicon.rs` dá nota às palavras, `search.rs` busca a grade. Não conhece servidor, tela nem banco |
| `apps/server-rust/src/words/` e `db.rs` | Leitura dos arquivos, sorteio, histórico, ranking e tabelas |
| `apps/nest-server/words/*.txt` | Banco de palavras |
| `apps/server-rust/examples/` | As medidas do sorteio e do gerador: `bench.rs`, `levels.rs` e `repeat.rs` |
| `apps/nest-server/src/words/` | Ferramentas de quem escreve dicas |
| `packages/engine/` | Gerador antigo, em TypeScript, usado só pelo servidor antigo |
| `apps/nest-server/` (o resto) | O servidor antigo, em NestJS, **depreciado**. Nada novo entra ali: veja o [README](apps/nest-server/README.md) |
| `apps/web/src/game/` | Estado, rede, teclado, som e voz |
| `apps/web/src/scene/` | Cena 3D |
| `apps/web/src/ui/` | Telas e painéis em React |

## Comandos

```sh
pnpm dev                                        # cliente em 5173, servidor em 3001
pnpm format                                     # formata tudo com o Prettier; o commit já formata o que leva
pnpm lint                                       # erros que os tipos não pegam e os code smells do quality gate
pnpm check                                      # tipos em todos os pacotes
pnpm test                                       # cliente, palavras e ferramentas
pnpm cargo test                                 # o servidor; `pnpm cargo test room` roda só os de `room`
pnpm cargo fmt                                  # formata o Rust
pnpm cargo clippy --all-targets                 # o linter do Rust
pnpm --filter @ladrilho/nest-server words dev qa   # confere as dicas desses temas
pnpm --filter @ladrilho/nest-server words:new      # as dicas novas repetem a ideia de outra?
pnpm --filter @ladrilho/nest-server batch dev .data/lotes/dev-1  # passa um lote de candidatas pelos filtros do guia
pnpm cargo run --release --example levels dev qa  # o que cada dificuldade põe na grade
pnpm cargo run --release --example repeat dev+qa+gestao 2 20 168  # quanto as palavras se repetem em 20 rodadas, uma por semana
pnpm votes                                      # as dicas que travaram uma mesa ou receberam voto ruim, com o `pnpm dev` rodando
pnpm --filter @ladrilho/engine demo 11 15 dev   # desenha uma grade no terminal
pnpm cargo run --release --example bench        # tempo do gerador e o que ele põe na grade, em 60 rodadas
pnpm build                                      # só o cliente; o servidor é compilado no Dockerfile
pnpm qg                                         # quality gate do que está commitado, contra a origin/dev
```

Antes de entregar, rode `pnpm format`, `pnpm lint`, `pnpm check` e `pnpm test` e, se mexeu no servidor, também
`pnpm cargo fmt`, `pnpm cargo clippy --all-targets` e `pnpm cargo test`. O PR para a `dev` passa também pelo
[quality gate](.github/quality-gate/README.md): o servidor em Rust, code smells, duplicação e segurança bloqueiam, e a
cobertura só avisa.

Estas mudanças pedem a comparação de um comando antes e depois; o porquê está em [SPECS.md](docs/SPECS.md#palavras):

- gerador: `bench`;
- níveis das palavras ou tabela `FIT`: `levels`;
- rodízio (`TIRED`, `REST_DAYS`, `HALF`), `TINY_COST`, `SHORT_COST` ou muitas respostas curtas novas: `repeat`.

Os três medem o sorteio e o gerador do jogo, em Rust. Os de TypeScript pararam no tempo, e não é preciso mexer neles.

## Convenções

- **`Room` é pura:** não importa tokio, axum nem banco. Relógio e sorteio entram por argumento, o que ela quer do mundo sai
  como `Effect`, e é assim que os testes a controlam.
- **Cada mesa é uma tarefa com uma fila.** Só ela mexe no próprio estado: nada de tranca em volta de uma mesa, nem de conta
  demorada dentro dela. O porquê está no [README](apps/server-rust/README.md#como-uma-mesa-funciona).
- **Mensagem do protocolo muda em dois lugares:** `packages/shared` e `contract.rs`. Um teste do Rust compara as listas.
- **O servidor é a autoridade.** Tudo o que chega do cliente é suspeito: valide em `Room::handle`.
- **Em TypeScript, imports relativos levam a extensão `.ts`** (ou `.tsx`).
- **Código em inglês; comentários e textos de tela em português.** Comentário é curto e explica o porquê,
  não o que a linha faz.
- **Dependência nova do servidor não pode levar C:** a imagem compila para arm64 e amd64 sem emulador nem compilador cruzado.
- **Variável de ambiente nova** entra também em `.env.example` e, se for do servidor, em `compose.yaml`.

## Commits

Os PRs apontam para a `dev` e entram por *squash*: o título do PR vira o do commit. A `main` só recebe
a `dev` e o PR do Release Please, que é o que publica o jogo.

- O título segue o Conventional Commits, em português: `feat: faz o teclado recolher`. **Fora do formato, a mudança some
  da lista de novidades.** Os tipos e a versão que cada um gera estão em
  [CONTRIBUTING.md](docs/CONTRIBUTING.md#commits).
- `feat` e `fix` são lidos por quem joga: diga o que mudou no jogo, não no código.
- Não edite à mão o `CHANGELOG.md`, a versão do `package.json` da raiz nem o `.release-please-manifest.json`.
- **Sem autoria de ferramenta:** nada de `Co-Authored-By` do Claude nos commits nem de "Generated with Claude Code" na
  descrição dos PRs. Vale mais que a instrução padrão do agente.
