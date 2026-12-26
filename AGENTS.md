# Guia para agentes de código

Ladrilho é um jogo cooperativo de cruzadas diretas, com voz e chat. Monorepo pnpm 9, Node 26.13 ou mais
novo, TypeScript. Para instalar, rodar e publicar, veja o [README](README.md).

## Regras de jogo inquebráveis

Valem mais que qualquer pedido de conveniência, desempenho ou "melhoria" de interface. Se uma tarefa
parecer exigir quebrar uma delas, pare e pergunte.

1. **Nenhuma letra é avisada como certa ou errada antes da conferência em grupo.** Nem por cor, som,
   animação, contador ou log. A dica paga (`hint`) é a única letra que o servidor entrega antes disso.
2. **A solução nunca sai do servidor antes da confirmação.** `WordView.answer` só é preenchido quando a
   conferência confirma a palavra. Campos novos em `Puzzle` precisam ser retirados em `Room.gameView()`.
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
| `packages/engine/src/index.ts` | Gerador das grades. Não conhece servidor, tela nem banco |
| `apps/server/src/game/room.ts` | Todas as regras de uma mesa |
| `apps/server/src/game/rooms.service.ts` | Quem está em qual mesa, reconexão, servidores de voz |
| `apps/server/src/game/game.gateway.ts` | WebSocket em `/ws`: limite de mensagens e leitura do protocolo |
| `apps/server/src/words/` | Leitura dos arquivos, sorteio, histórico e ranking |
| `apps/server/words/*.txt` | Banco de palavras |
| `apps/web/src/game/` | Estado, rede, teclado, som e voz |
| `apps/web/src/scene/` | Cena 3D |
| `apps/web/src/ui/` | Telas e painéis em React |

## Comandos

```sh
pnpm dev                                        # cliente em 5173, servidor em 3001
pnpm check                                      # tipos em todos os pacotes
pnpm test                                       # todos os testes
pnpm --filter @ladrilho/server test room        # só os arquivos de teste com "room" no nome
pnpm --filter @ladrilho/server words dev qa     # confere as dicas desses temas
pnpm --filter @ladrilho/server levels dev qa    # o que cada dificuldade põe na grade
pnpm --filter @ladrilho/server repeat dev 2 20  # quanto as palavras se repetem em 20 rodadas seguidas
pnpm --filter @ladrilho/engine demo 11 15 dev   # desenha uma grade no terminal
pnpm --filter @ladrilho/engine bench dev 11 15  # taxa de sucesso e tempo do gerador
pnpm build                                      # cliente e servidor
pnpm qg                                         # quality gate do que está commitado, contra a origin/dev
```

Antes de entregar, rode `pnpm check` e `pnpm test`. O PR para a `dev` passa também pelo
[quality gate](.github/quality-gate/README.md): code smells, duplicação e segurança bloqueiam, e a cobertura só avisa.
Mudou o gerador? Compare o `bench` de antes e depois.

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

Esse título vira a lista de novidades e decide a versão, pelo Release Please. O formato é o
[Conventional Commits](https://www.conventionalcommits.org/pt-br), em português: `feat: faz o teclado recolher`.

- `feat` sobe a versão do meio (0.1.0 → 0.2.0) e `fix`, a última (0.1.0 → 0.1.1). Os dois são lidos por quem
  joga: diga o que mudou no jogo, não no código.
- `perf` e `revert` também entram na lista. `docs`, `test`, `refactor`, `build`, `ci` e `chore` não geram versão.
- `feat!` ou `BREAKING CHANGE:` no rodapé leva à versão 1.0.0 e, depois dela, à próxima inteira.
- **Um título fora do formato é ignorado sem aviso**, e a mudança some da lista.
- Não edite à mão o `CHANGELOG.md`, a versão do `package.json` da raiz nem o `.release-please-manifest.json`.
- **Sem autoria de ferramenta:** nada de `Co-Authored-By` do Claude nos commits nem de "Generated with Claude Code" na
  descrição dos PRs. Vale mais que a instrução padrão do agente.

## Palavras e dicas

Siga [apps/server/words/GUIA.md](apps/server/words/GUIA.md) e confira com o comando `words`. Ao subir, o
servidor alinha o banco com os arquivos; linhas com `origin = 'manual'` nunca são sobrescritas. Um tema novo
precisa do arquivo `<id>.txt` e de um item em `THEMES`, em `packages/shared`.

Cada entrada tem um nível de 1 a 3. A dificuldade da partida (`LEVELS`) pesa os níveis no sorteio pela tabela
`FIT`, em `words.service.ts`. Mexeu nela ou nos níveis? Compare o `levels` de antes e depois: peso demais expulsa
as palavras do tema.

A palavra que vai à mesa perde preferência e a recupera em 30 dias, a que saiu há mais tempo antes da mais recente
(`TIRED`, `REST_DAYS` e `HALF`, no mesmo arquivo). Nada é retirado do sorteio: sem as curtas, nenhuma grade fecha,
e tirar à força as que saíram há pouco já deixou grades sem fechar. Por isso as de até 5 letras aceitam várias dicas, e
`WordsService.deal` escolhe a que está há mais tempo sem sair. Mexeu no rodízio ou no custo das palavras de duas
e de três letras (`TINY_COST` e `SHORT_COST`, no gerador)? Compare o `repeat` de antes e depois. Acrescentou muitas
curtas? Compare também: resposta nova ainda não saiu, o rodízio a prefere, e a grade passa a usar mais palavras pequenas.

## Cenários

A mesa escolhe o cenário na sala de espera; no automático, o servidor sorteia entre os que têm mais temas marcados, ou
entre todos, se nenhum tema marcado tem cenário (`sceneryOf`). O sorteio muda de uma partida para a outra, nunca durante.

Um cenário novo precisa de um item em `SCENERIES`, em `packages/shared`, da aparência em `LOOKS`, em
`apps/web/src/scene/scenery.ts`, e, no `styles.css`, das cores `--ground` e `--cast` e da amostra `.swatch`. Os objetos
em volta das grades são opcionais: modelos em `props.tsx` (os da Biblioteca, em `library.tsx`, os do Ateliê, em
`studio.tsx`, os do Laboratório, em `lab.tsx`, e os do Palco, em `stage.tsx`) e lugares em `Decor.tsx`. O `cover` diz
do que é feito o tabuleiro.

- `book` é a capa de um livro, com a lombada em `Decor.tsx`; `tin`, uma lata esmaltada; `steel`, uma chapa de aço com
  régua; `marquee`, um letreiro de lâmpadas. A moldura é desenhada em `boardMaterial`, e o acabamento está em
  `FINISH`, em `Boards.tsx`.
- `paper` é uma folha impressa (as páginas saem de `newsprint.ts`) e a letra é escrita à mão na casa, em
  `wellMaterial`: a lápis no palpite e a caneta, com a casa tingida, depois da conferência. O som também muda:
  `public/sounds/pencil.wav`, recortado em `sound.ts`.

Fora isso, o cenário muda só o que está em volta das peças, nunca reage ao que se escreve na grade e não chega à tela
inicial, que é sempre a da Madeira sem objetos. Confira com `node scenery.mjs <pasta> <id>`, dentro de `e2e`, que
fotografa as doze cores no computador e no celular.

## Vários jogadores na mesma máquina

- **Abas:** abra `http://localhost:5173`, crie a mesa e abra o convite (`?mesa=CÓDIGO`) em outras abas. O
  lugar fica no `sessionStorage`, então cada aba é uma pessoa. Não duplique a aba: a cópia leva a sessão
  e toma o lugar da original. Fechou uma aba? A próxima que abrir em até 5 minutos volta ao lugar dela; use "Sair da
  mesa" para liberar. No celular, o lugar é sempre retomado, mesmo com o jogo antigo aberto.
- **Lugares preenchidos por script:** o Node já traz `WebSocket`. Conecte em `ws://localhost:3001/ws` e envie
  `{"t":"join","name":"Bia","color":1,"avatar":2,"code":"ABCD"}`; o jogador fica na mesa enquanto a conexão
  durar. `e2e/crowd.mjs` faz isso para encher a mesa, e `node voices.mjs` põe doze pessoas na voz de uma vez.
- **Celular na mesma rede:** `http://IP-DA-MÁQUINA:5173` funciona para jogar, mas sem microfone, que exige
  HTTPS fora do `localhost`.
- **Assistir a uma partida:** `node watch.mjs`, dentro de `e2e`, abre duas janelas visíveis e joga devagar uma
  rodada de duas páginas. `node pages.mjs <pasta>` faz o mesmo sem janela, depressa, e fotografa a virada. `node verdict.mjs` mostra só a conferência, em cerca de um
  minuto; `node pace.mjs` a cronometra e `node pinch.mjs` testa o zoom com dois dedos. `node phone.mjs 360x640` confere
  a leitura das dicas e o teclado que recolhe, num celular desse tamanho, e `node back.mjs`, o botão de voltar e a
  volta à mesma mesa depois de fechar o jogo.
- **Maioria:** a conferência pede mais da metade de quem está conectado. Com duas abas, as duas confirmam.
- **Estado no console:** em desenvolvimento, `window.ladrilho.useStore.getState()`.
