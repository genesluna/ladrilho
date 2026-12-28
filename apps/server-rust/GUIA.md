# O servidor em Rust, para quem vem do NestJS

É o servidor do jogo. Ele nasceu como uma reescrita do antigo, em NestJS ([`apps/nest-server`](../nest-server), hoje depreciado):
mesmo protocolo, mesmo banco, mesmo cliente. Este guia explica o que muda de uma linguagem para a outra, com o código daqui.

## Rodar

Não precisa instalar Rust: tudo roda no Docker, a partir da raiz do repositório.

```sh
pnpm dev                          # o jogo inteiro: servidor em 3001, com um banco só dele, e cliente em 5173
pnpm cargo test                   # os testes; `pnpm cargo test mesa` roda só os que têm "mesa" no nome
pnpm cargo clippy --all-targets   # o linter
pnpm cargo fmt                    # a formatação
```

Ao salvar um arquivo em `src`, o `pnpm dev` refaz o servidor e o reinicia, em cerca de meio minuto. Com o Rust instalado, o `cargo`
direto também serve: defina `DATABASE_URL` para rodar e `TEST_DATABASE_URL` para testar. A versão vem do `rust-toolchain.toml`, e o
`Dockerfile` da raiz usa a mesma: mude as duas juntas.

## Onde foi parar cada coisa

| NestJS | Rust | O que mudou |
| --- | --- | --- |
| `main.ts`, módulos e `@Inject` | `main.rs` | A montagem é explícita: cinco linhas que criam uma peça e a entregam à próxima |
| `GameGateway` | `socket.rs` | Uma tarefa lê, outra escreve |
| `RoomsService` | `tables.rs` e `table.rs` | O registro das mesas, e cada mesa como uma tarefa própria |
| `Room` | `room.rs` | Continua pura; devolve efeitos em vez de chamar funções |
| `WordsService` | `words/` e `db.rs` | As dicas ficam na memória; do banco vem só o que as pessoas viram |
| `packages/engine` | `engine/` | A mesma busca, com a mesma grade para a mesma semente |
| `packages/shared` | `contract.rs` | Um espelho escrito à mão; os testes acusam se as listas se separarem |

## Como uma mesa funciona

No servidor antigo havia uma linha de execução. Duas mensagens nunca rodam ao mesmo tempo, e por isso o `RoomsService` pode guardar tudo em
`Map` sem pensar em concorrência. O preço é que uma conta demorada para todo mundo.

O tokio roda em todos os núcleos, então duas mensagens podem chegar no mesmo instante. Em vez de pôr trancas em volta da mesa,
cada uma é uma **tarefa** com uma **fila**, e só ela mexe no que é dela:

```text
conexão da Ana ──┐
conexão da Bia ──┴──> fila da mesa ──> Table (dona da Room e dos lugares) ──> fila de saída de cada conexão
```

O coração é o laço de `Table::run`:

```rust
tokio::select! {
    Some(event) = inbox.recv() => self.on(event),
    round = drawn(&mut self.drawing) => self.dealt(round),
    () = sleep_until(wake), if tem_hora_marcada => self.tick(),
}
```

É o equivalente a um `Promise.race` entre "chegou um pedido", "a rodada ficou pronta" e "deu a hora". Dentro de uma mesa tudo continua em sequência, como
no Node; entre mesas, tudo corre em paralelo. Uma tarefa parada custa alguns kilobytes, e não uma thread.

Consequências que valem conhecer:

- **Não há `setTimeout`.** Voto, tolerância de reconexão e mesa vazia são só horas guardadas; a mesa dorme até a mais próxima.
  Some o `clearTimeout` esquecido, e nenhum temporizador velho dispara sobre um estado novo.
- **Perguntar é mandar um envelope com resposta.** Para entrar, a conexão manda `Event::Join` com um `oneshot`, um canal de uma
  mensagem só, e espera por ele. É uma `Promise` cujo `resolve` viaja dentro do pedido.
- **Cancelar é soltar.** Uma `Promise` corre até o fim mesmo que ninguém a espere. Um futuro só anda enquanto alguém o guarda: quando
  a mesa esvazia, ela solta a rodada que pediu, e o gerador pula o pedido.
- **A única tranca** é a do registro em `Tables`, que acha a mesa pelo código. Ela dura uma consulta ao mapa e nunca atravessa um
  `await`: o compilador recusaria, porque a tarefa poderia continuar em outra thread com a tranca na mão.
- **Um erro grave fica na mesa em que aconteceu.** Se uma tarefa morrer, o `impl Drop for Table` a tira do registro, e as outras
  seguem jogando.

## Como o WebSocket funciona

O `ws` do Node entrega eventos: `on('message')`, `on('close')`. Aqui a conexão é um fluxo que a gente lê num laço, e o fim do laço
é o fim da conexão. Não há como esquecer de tratar o `close`.

`socket.split()` separa a leitura da escrita, e cada metade vai para uma tarefa:

- **Quem escreve** só esvazia uma fila. Um navegador lento atrasa a própria fila, e não a mesa.
- **Quem lê** cuida do limite de mensagens, do ping a cada 25 s, que precisa voltar com o mesmo conteúdo, e repassa o resto à mesa.

A mesa não conhece o socket, só um `Conn`, que é a ponta da fila. Por isso os testes criam conexões sem rede nenhuma.

Duas miudezas que o Node resolvia sozinho:

- `set_nodelay(true)` em `main.rs`: sem ele o sistema junta mensagens pequenas antes de enviar, e cada letra digitada é uma.
- Uma mensagem para doze pessoas é serializada uma vez. As doze filas levam um ponteiro contado para o mesmo texto.

## O que muda na linguagem

**Posse.** Cada valor tem um dono, e passar adiante é entregar: depois de `queue.send(job)`, `job` não existe mais aqui. É isso que
permite trocar dados entre threads sem cópia e sem corrida. Onde o TS partilha uma referência, em Rust se escolhe: emprestar
(`&T`), emprestar para mudar (`&mut T`, um por vez), clonar, ou dividir a posse com `Arc`, um ponteiro que conta os donos.

**Emprestar para mudar é exclusivo.** O compilador não deixa ler `self.players` enquanto alguém segura `&mut self`. Foi o que mais
mudou o desenho: em TS, `Room` chama `deps.send(...)` no meio de uma regra. Aqui ela anota um `Effect` numa lista, e a mesa os
executa depois, em `settle`. O teste também ganha: confere uma lista, sem função falsa.

**`enum` com dados.** `ClientMsg` é a união discriminada por `t` do TypeScript, com duas diferenças: existe em tempo de execução, e o
`match` não compila se faltar um caso.

**O tipo é conferido na chegada.** Em TS, `msg as ClientMsg` é uma promessa, e a `Room` confere campo a campo com `typeof`. Aqui o
serde lê o JSON direto para o tipo: o que não serve chega como `None`, ou nem chega.

**Sem `null` e sem exceção.** `Option<T>` é o valor que pode faltar, `Result<T, E>` é o que pode falhar, e os dois precisam ser abertos
para usar. O `?` faz o papel do `await` que propaga o erro, mas aparece na assinatura e no lugar em que pode sair.

**Sem injeção.** O que era `@Inject(WordsService)` é um argumento. Só há uma costura, o trait `Library`, porque os testes das mesas
precisam trocar o serviço de palavras. `Arc<dyn Library>` é a interface do TS, com a implementação decidida em tempo de execução.

**O que é secreto não tem como sair.** `room::Word`, que guarda a solução, não implementa `Serialize`: mandá-la ao cliente por engano
é erro de compilação. Em TS, a regra 2 do [AGENTS.md](../../AGENTS.md) depende de alguém lembrar de tirar os campos em `gameView()`.

**Assíncrono não é paralelo.** Uma tarefa do tokio só cede a vez no `await`, como no Node. Montar uma grade ocupa o processador por
mais de 100 ms, e por isso roda numa thread comum, em `words/generator.rs`, com uma fila. Fica um núcleo livre para quem joga.

## O que ficou diferente de propósito

| Assunto | TypeScript | Rust |
| --- | --- | --- |
| Banco no desenvolvimento | Postgres embutido (PGlite) se faltar `DATABASE_URL` | `DATABASE_URL` é obrigatória |
| Palavras editadas à mão no Postgres | Valem na rodada seguinte | Valem em até 5 minutos, quando a memória é relida |
| Número mandado como texto (`"word": "3"`) | Às vezes aceito, por acaso | Recusado; o cliente não manda isso |
| Mesa que esvazia enquanto a rodada é montada | A partida começa sem ninguém, e quem chega a encontra em curso | Desiste da rodada; quem chega começa quando quiser |
| Mensagem ilegível | Não conta no limite por segundo | Conta |
| Mensagem maior que 64 KB | Fecha com 1009 | Fecha sem código (1006); o cliente reconecta nos dois casos |

As ferramentas de palavras (`words`, `batch`, `levels`, `repeat`...) continuam em TypeScript, com os testes delas. O `votes` veio
para cá: é o próprio servidor, chamado como `ladrilho-server votes`.

**O sorteio e o gerador ainda existem nos dois lados**, porque o `levels`, o `repeat` e o `bench` medem os de TypeScript. Mudou um?
Mude o outro. Os testes comparam os números (`FIT`, `TIRED`, `TINY_COST`...), mas não a lógica.

## Como sabemos que é igual

- **Testes:** os de mesa, pessoas, palavras, leitura dos arquivos e motor foram portados um a um. Ficaram em TypeScript os das
  ferramentas de palavras e os três do cenário automático, que é decidido no cliente.
- **Partidas sorteadas:** [`parity/record.ts`](parity/record.ts) joga na mesa em TypeScript, com jogadas certas, erradas e malformadas, e
  [`examples/replay.rs`](examples/replay.rs) repete tudo na de Rust e compara cada mensagem.
- **Ao vivo:** [`parity/live.ts`](parity/live.ts) passa o mesmo roteiro pelos dois servidores no ar, por WebSocket e HTTP.

Isso valeu para a troca. Daqui em diante as regras mudam só aqui, e as duas últimas comparações vão acusar cada diferença nova.

## Medições

Num PC, cada servidor com 2 núcleos e 512 MB, em 27/12/2026, com [`parity/load.ts`](parity/load.ts). A VPS é mais lenta e ainda não foi medida.

| | TypeScript | Rust |
| --- | --- | --- |
| Uma mesa começa | 420 a 540 ms | 140 a 170 ms |
| Dez juntas, a última começa | 7,0 a 7,9 s | 1,5 a 1,9 s |
| Pior atraso de quem conversa enquanto isso | 260 a 370 ms | 1 ms |
| Pico de memória | 399 MB | 33 MB |

O alocador `mimalloc` baixaria as dez mesas em mais 25%, ao custo do triplo de memória e de uma dependência em C. Ficou de fora.
