# Guia para agentes de código

Ladrilho é um jogo cooperativo de cruzadas diretas, com voz e chat. Monorepo pnpm 9, Node 26.13 ou mais
novo, TypeScript. Para instalar, rodar e publicar, veja o [README](README.md).

**O que faz este jogo ser bom ou ruim é a qualidade das palavras e das dicas.** É o nosso foco e o nosso diferencial: grade,
cena, som e código existem para levar uma boa dica à mesa. Entre duas tarefas, a que melhora o acervo vem antes; e nenhuma
quantidade compensa dica fraca, errada ou repetida. A régua está no [GUIA.md](apps/server/words/GUIA.md#a-régua-da-releitura).

Aqui fica só o que vale para qualquer tarefa. Leia o documento do assunto **antes** de mexer nele, e atualize-o no mesmo PR
se a mudança o desmentir:

| Vai mexer em | Leia |
| --- | --- |
| Regra da mesa, pontos, dificuldade, sorteio das palavras ou cenário | [docs/SPECS.md](docs/SPECS.md) |
| Mensagem do protocolo, estado do cliente ou divisão entre as partes | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Tabela, consulta ou migração | [docs/DATABASE.md](docs/DATABASE.md) |
| Nomes, datas e tempo, testes | [docs/CONVENTIONS.md](docs/CONVENTIONS.md) |
| Palavras e dicas | [apps/server/words/GUIA.md](apps/server/words/GUIA.md) |
| Commit, PR, teste com várias pessoas ou roteiro de `e2e/` | [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) |

## Regras de jogo inquebráveis

Valem mais que qualquer pedido de conveniência, desempenho ou "melhoria" de interface. Se uma tarefa
parecer exigir quebrar uma delas, pare e pergunte.

1. **Nenhuma letra é avisada como certa ou errada antes da conferência em grupo.** Nem por cor, som,
   animação, contador ou log. Antes disso o servidor só entrega a letra da dica paga (`hint`) e a palavra que
   a maioria da mesa votou para ver (`open`).
2. **A solução nunca sai do servidor antes da confirmação.** `WordView.answer` só é preenchido quando a
   conferência confirma a palavra ou a maioria vota para vê-la. Campos novos em `Puzzle` precisam ser
   retirados em `Room.gameView()`.
3. **A grade é sempre um retângulo cheio.** Toda casa é letra ou dica, sem casa vazia nem espaço entre
   palavras. A primeira linha e a primeira coluna alternam dica e letra.
4. **Nenhuma palavra repete na rodada**, nem entre páginas diferentes.
5. **Cor e bicho são únicos na mesa.** Se o pedido já tem dono, sai o próximo livre. Por isso
   `MAX_PLAYERS` não pode passar do número de cores em `GLAZES`.
6. **A lista `ANIMALS` e os arquivos em `apps/web/public/avatars` só crescem no fim.** O índice trafega
   na rede, fica gravado no ranking e dá nome ao arquivo (`0.webp`, `1.webp`...).
7. **As páginas abrem uma por vez.** A próxima só sai do servidor quando todas as palavras da atual foram
   confirmadas (`Room.turnPage`). Até lá o cliente sabe apenas que ela existe (`PuzzleView.pages`).
8. **Migrações só se acrescentam.** Nunca edite, remova ou reordene um item de `MIGRATIONS` em
   `apps/server/src/db/db.ts`: a posição na lista é o identificador gravado no banco.

## Onde fica cada coisa

| Caminho | Papel |
| --- | --- |
| `packages/shared/src/index.ts` | Contrato entre cliente e servidor: mensagens, constantes, geometria da grade |
| `packages/engine/src/` | Gerador das grades: `lexicon.ts` dá nota às palavras, `search.ts` busca a grade. Não conhece servidor, tela nem banco |
| `apps/server/src/game/room.ts` | Todas as regras de uma mesa |
| `apps/server/src/game/rooms.service.ts` | Quem está em qual mesa, reconexão, servidores de voz |
| `apps/server/src/game/game.gateway.ts` | WebSocket em `/ws`: limite de mensagens e leitura do protocolo |
| `apps/server/src/words/` | Leitura dos arquivos, sorteio, histórico e ranking |
| `apps/server/words/*.txt` | Banco de palavras |
| `apps/server-rust/` | O mesmo servidor em Rust, ainda fora da produção. Regra ou mensagem que mudar em `apps/server` muda aqui também: veja o [GUIA.md](apps/server-rust/GUIA.md) |
| `apps/web/src/game/` | Estado, rede, teclado, som e voz |
| `apps/web/src/scene/` | Cena 3D |
| `apps/web/src/ui/` | Telas e painéis em React |

## Comandos

```sh
pnpm dev                                        # cliente em 5173, servidor em 3001
pnpm format                                     # formata tudo com o Prettier; o commit já formata o que leva
pnpm lint                                       # erros que os tipos não pegam e os code smells do quality gate
pnpm check                                      # tipos em todos os pacotes
pnpm test                                       # todos os testes
pnpm --filter @ladrilho/server test room        # só os arquivos de teste com "room" no nome
pnpm --filter @ladrilho/server words dev qa     # confere as dicas desses temas
pnpm --filter @ladrilho/server words:new        # as dicas novas repetem a ideia de outra?
pnpm --filter @ladrilho/server batch dev .data/lotes/dev-1  # passa um lote de candidatas pelos filtros do guia
pnpm --filter @ladrilho/server votes            # as dicas que travaram uma mesa ou receberam voto ruim
pnpm --filter @ladrilho/server levels dev qa    # o que cada dificuldade põe na grade
pnpm --filter @ladrilho/server repeat dev+qa+gestao 2 20 168  # quanto as palavras se repetem em 20 rodadas, uma por semana
pnpm --filter @ladrilho/engine demo 11 15 dev   # desenha uma grade no terminal
pnpm --filter @ladrilho/engine bench dev 11 15  # taxa de sucesso e tempo do gerador
pnpm build                                      # cliente e servidor
pnpm qg                                         # quality gate do que está commitado, contra a origin/dev
```

Antes de entregar, rode `pnpm format`, `pnpm lint`, `pnpm check` e `pnpm test`. O PR para a `dev` passa também pelo
[quality gate](.github/quality-gate/README.md): code smells, duplicação e segurança bloqueiam, e a cobertura só avisa.

Estas mudanças pedem a comparação de um comando antes e depois; o porquê está em [SPECS.md](docs/SPECS.md#palavras):

- gerador: `bench`;
- níveis das palavras ou tabela `FIT`: `levels`;
- rodízio (`TIRED`, `REST_DAYS`, `HALF`), `TINY_COST`, `SHORT_COST` ou muitas respostas curtas novas: `repeat`.

## Convenções

- **Injeção sempre explícita:** `constructor(@Inject(WordsService) private readonly words: WordsService)`.
  O esbuild e o tsx não emitem os metadados de tipos (`emitDecoratorMetadata`), e sem o `@Inject` a
  dependência não chega.
- **`Room` é pura:** não importa NestJS, `ws` nem banco. O que vem de fora entra por `RoomDeps`, inclusive
  relógio e sorteio, e é assim que os testes a controlam.
- **O servidor é a autoridade.** Tudo o que chega do cliente é suspeito: valide em `Room.handle`.
- **Imports relativos levam a extensão `.ts`** (ou `.tsx`).
- **Código em inglês; comentários e textos de tela em português.** Comentário é curto e explica o porquê,
  não o que a linha faz.
- **Dependência do servidor usada em produção vai em `dependencies`:** o esbuild não embute pacotes, e a
  imagem só leva essas. O pglite é só de desenvolvimento. Dependência nativa exige rever o `Dockerfile`.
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
