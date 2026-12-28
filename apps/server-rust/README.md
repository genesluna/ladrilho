# O servidor do Ladrilho

Em Rust, com axum e tokio. Atende o WebSocket das mesas, aplica as regras do jogo, sorteia as palavras, monta as grades e guarda o
histórico no Postgres. Em produção também entrega o cliente compilado.

As regras do jogo estão em [SPECS.md](../../docs/SPECS.md); as mensagens e a divisão entre as partes, em
[ARCHITECTURE.md](../../docs/ARCHITECTURE.md); as tabelas, em [DATABASE.md](../../docs/DATABASE.md).

## Rodar

Tudo roda no Docker, a partir da raiz do repositório, sem instalar Rust:

```sh
pnpm dev                          # o jogo inteiro: servidor em 3001, com um banco só dele, e cliente em 5173
pnpm cargo test                   # os testes; `pnpm cargo test mesa` roda só os que têm "mesa" no nome
pnpm cargo clippy --all-targets   # o linter
pnpm cargo fmt                    # a formatação
pnpm votes                        # as dicas a rever, com o `pnpm dev` rodando
```

Ao salvar um arquivo em `src`, o `pnpm dev` refaz o servidor e o reinicia, em cerca de meio minuto.

Com o Rust instalado, o `cargo` direto também serve: defina `DATABASE_URL` para rodar e `TEST_DATABASE_URL` para testar. As outras
variáveis estão no [`.env.example`](../../.env.example), e a leitura delas, em `config.rs`. A versão do Rust vem do
`rust-toolchain.toml`, e o `Dockerfile` da raiz usa a mesma: mude as duas juntas.

## O código

| Em `src/` | Papel |
| --- | --- |
| `main.rs` | A partida: lê a configuração, migra o banco, carrega as palavras e abre a porta, nessa ordem |
| `web.rs` | As rotas HTTP, a entrada do WebSocket e os arquivos do cliente |
| `socket.rs` | Uma conexão: limite de mensagens, ping e leitura do JSON |
| `tables.rs` | As mesas abertas e os códigos delas |
| `table.rs` | Uma mesa em funcionamento: os lugares, a reconexão e as horas marcadas |
| `room.rs` | As regras de uma mesa, sem rede, banco nem relógio |
| `contract.rs` | As mensagens e as constantes, espelho de `packages/shared` |
| `words/` | A carga dos arquivos, o sorteio (`bank.rs`), a fila das grades (`generator.rs`) e o histórico |
| `engine/` | O gerador: `lexicon.rs` dá nota às palavras e as põe em árvore, `search.rs` busca a grade |
| `db.rs` | As migrações e todas as consultas |
| `review.rs` | O comando `ladrilho-server votes` |
| `health.rs` | O comando `ladrilho-server health`, que o Docker usa para saber se o servidor atende |

Em `examples/` ficam as ferramentas de quem desenvolve, que não entram no servidor: as [medidas](#medir-o-gerador) e, em `words/`, as de
quem escreve dicas (`pnpm words`).

Quem chega passa por `web`, `socket` e `tables` e daí fala direto com a sua `table`, que usa `room` para as regras e `words` para as
rodadas. A `room` só conhece o contrato e o sorteio do acaso, e o `engine` não conhece ninguém.

## Como uma mesa funciona

Cada mesa é uma **tarefa** do tokio com uma **fila**, e só ela mexe no próprio estado. Dentro de uma mesa tudo acontece em sequência;
entre mesas, em paralelo, em todos os núcleos.

```text
conexão da Ana ──┐
conexão da Bia ──┴──> fila da mesa ──> Table (dona da Room e dos lugares) ──> fila de saída de cada conexão
```

O laço está em `Table::run` e espera por três coisas: um pedido na fila, a rodada que o gerador montou e a próxima hora marcada.

- **`Room` devolve efeitos.** Uma regra não envia nem grava nada: anota um `Effect`, e a mesa os executa depois, em `settle`. É por isso
  que os testes jogam partidas inteiras conferindo uma lista.
- **Não há temporizador solto.** Votação, tolerância de reconexão e mesa vazia são horas guardadas, e a mesa dorme até a mais
  próxima.
- **A única tranca** é a do registro em `Tables`, que acha a mesa pelo código. Ela dura uma consulta ao mapa e nunca atravessa um
  `await`.
- **Um erro grave fica na mesa em que aconteceu.** Se a tarefa morrer, o `impl Drop for Table` a tira do registro, e as outras seguem.
- **A solução não tem como sair por engano.** `room::Word`, que a guarda, não implementa `Serialize`.

## Como uma conexão funciona

O `socket.rs` divide cada conexão em duas tarefas:

- **Quem lê** cuida do limite de mensagens e do ping a cada 25 s, que precisa voltar com o mesmo conteúdo, e repassa o resto à mesa.
- **Quem escreve** só esvazia uma fila. Um navegador lento atrasa a própria fila, e não a mesa.

A mesa só conhece um `Conn`, a ponta dessa fila, e os testes criam conexões sem rede nenhuma. Uma mensagem para doze pessoas é
convertida em texto uma vez só.

## Como uma rodada nasce

1. A mesa pede a rodada antes do clique, depois de 1 segundo sem mudar as opções nem as pessoas (`Table::foresee`), e continua
   atendendo. O pedido (`Order`) diz tudo o que decide a rodada: se ele muda, a mesa solta o que pediu e pede de novo.
2. `words/` busca no Postgres o que as pessoas da mesa já viram. As dicas já estão na memória.
3. O pedido entra na fila do gerador, uma thread só, que sorteia as candidatas e monta uma rodada por vez. Isso ocupa um núcleo por
   mais de 100 ms; a VPS tem dois, e o outro fica para quem está jogando.
4. Para cada lugar da rodada, ele monta cinco grades e fica com a melhor. Se alguém que já clicou entra na fila,
   ele para de comparar e o atende antes das rodadas adiantadas (`Hurry`).
5. A rodada volta para a mesa e espera o clique. Se a mesa desistiu dela enquanto isso, o gerador pula o pedido.

A memória das dicas é relida a cada 5 minutos: é quanto uma edição feita à mão no banco pode demorar para valer.

## Testes

Ficam ao lado de cada módulo, e o nome de cada um é a regra que ele confere. Os de banco criam um Postgres vazio por teste, com as
migrações de verdade. Os de mesa usam o relógio parado do tokio: cinco minutos de espera passam na hora.

Alguns leem o lado de fora da pasta, e quebram quando os dois se separam:

- `contract.rs` contra as listas de `packages/shared`;
- `db.rs` contra as migrações do servidor antigo, que os bancos já têm aplicadas;
- os testes de `examples/words` contra as dicas do jogo.

## Medir o gerador

Três comandos jogam rodadas com o sorteio e o gerador do jogo, só na memória. Quando rodá-los e o que olhar está em
[SPECS.md](../../docs/SPECS.md#palavras):

```sh
pnpm cargo run --release --example bench                           # o tempo, e o que vai para a grade
pnpm cargo run --release --example levels dev qa                   # o que cada dificuldade põe na grade
pnpm cargo run --release --example repeat dev+qa+gestao 2 20 168   # temas, nível, rodadas e horas entre elas
```

O tempo que eles mostram é o da sua máquina, e não o da VPS. A última linha do `bench`, a impressão, só muda se alguma grade mudar: numa
mudança que é só de velocidade, ela precisa ficar igual.

## Desempenho

Para medir a espera com várias mesas começando juntas, suba o servidor e rode:

```sh
pnpm --filter @ladrilho/nest-server exec tsx ../server-rust/parity/load.ts http://localhost:3001 10
```

O terceiro número, se houver, é quanto as mesas ficam na sala de espera antes do clique, em milissegundos: com 300, o padrão, nenhuma
rodada foi montada antes.

Na VPS, ARM de 2 núcleos, com 512 MB para o servidor, em 28/12/2026, com prioridade baixa e ao lado do jogo no ar:

| | Sem rodada pronta | Com a rodada pronta |
| --- | --- | --- |
| Uma mesa começa | 0,5 a 0,8 s | 1 a 2 ms |
| Dez juntas, a última começa | 2,3 a 2,4 s | 8 a 9 ms |

Quem conversava enquanto isso esperou no pior caso 11 ms, e o servidor usava 18 MB no fim. Dez mesas abertas ao mesmo tempo levam alguns
segundos para ficar todas prontas: clicando 3 segundos depois, a última ainda esperou 1,9 s.

O alocador `mimalloc` montaria as grades mais depressa, ao custo do triplo de memória e de uma dependência em C. Ficou de fora.
