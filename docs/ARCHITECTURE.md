# Arquitetura

Como as partes do Ladrilho se encaixam e por quê. O que o jogo faz está em [SPECS.md](SPECS.md), e as tabelas, em
[DATABASE.md](DATABASE.md).

## Visão geral

```mermaid
flowchart LR
    subgraph web["Navegador · apps/web"]
        ui["ui/<br>telas em React"]
        scene["scene/<br>cena em three.js"]
        game["game/<br>estado, rede, voz"]
        ui <--> game
        scene <--> game
    end
    subgraph server["Servidor em Rust · apps/server"]
        socket["socket<br>uma por conexão"] --> tables["Tables<br>acha a mesa"]
        tables --> table["Table<br>uma tarefa por mesa"]
        table --> room["Room<br>regras da mesa"]
        table --> words["Words<br>sorteio e histórico"]
        words --> engine["engine<br>gerador das grades"]
    end
    game <-- "WebSocket /ws" --> socket
    ui -- "HTTP /api" --> server
    words --> db[("Postgres")]
    game <-. "voz: WebRTC" .-> other["Outros navegadores"]
```

O contrato entre os dois lados, com as mensagens, as constantes e a geometria da grade, fica em `packages/shared`. O cliente
o usa direto, e o servidor tem um espelho dele em `contract.rs`; um teste acusa se as listas ou o formato das mensagens se
separarem.

Em produção é um processo só: o servidor também entrega o cliente compilado.

O banco de palavras fica em `words/`, na raiz, um arquivo por tema. O servidor o carrega ao subir.

## Decisões que explicam o resto

- **O servidor é a autoridade.** O cliente envia intenções ("pus um A na casa 12"), e o servidor valida e avisa a mesa.
  A solução nunca sai dele antes da hora, então nem quem abre o console do navegador consegue vê-la.
- **As mesas vivem na memória.** Isso deixa as regras simples e rápidas, mas obriga a rodar uma única instância, e
  reiniciar o servidor encerra as partidas. No Postgres ficam só as palavras e o histórico.
- **Cada mesa é uma tarefa com uma fila.** Dentro de uma mesa tudo acontece em sequência; entre mesas, em paralelo, em todos
  os núcleos. Uma mesa nunca espera por outra.
- **`Room` é pura.** Não importa tokio, axum nem banco. A hora e a semente do acaso entram por argumento, e o que ela quer
  do mundo (enviar, sortear, gravar) sai como uma lista de `Effect`. Por isso os testes jogam partidas inteiras sem subir nada.
- **O áudio não passa pelo servidor.** A voz é uma malha WebRTC, cada navegador ligado a todos os outros. O servidor só
  repassa a negociação (`signal`), sem ler o conteúdo.

## Servidor

| Peça | Cuida de | Não sabe de |
| --- | --- | --- |
| `socket.rs` | conexões, limite de mensagens, leitura do JSON | regras do jogo |
| `tables.rs` | os códigos, achar a mesa certa, servidores de voz | regras do jogo |
| `table.rs` | quem está em cada lugar, reconexão, votos vencidos, mesa vazia | regras do jogo |
| `room.rs` | todas as regras de uma mesa | rede e banco |
| `words/` | carga dos arquivos, sorteio, rodízio, votos nas dicas e ranking | mesas em andamento |
| `engine/` | montar uma grade com as palavras que recebe | todo o resto |
| `db.rs` | as migrações e as consultas | todo o resto |

Os endereços HTTP estão em `web.rs`: `/health`, `/api/ranking` e `/api/mesa/{code}`, que diz de quem é o convite.

Cada aba diz a versão da conversa que conhece (`PROTOCOL`, em `packages/shared` e em `contract.rs`) ao entrar numa mesa e ao
consultar um convite. Se não é a do servidor, ela não entra e mostra o aviso para recarregar a página. Suba o número quando uma aba
que ficou aberta fosse entender errado o que o servidor novo envia: um campo que mudou de sentido ou uma grade que ela não sabe
desenhar. Um campo a mais, que ela só ignora, não pede isso. Até a 0.5.0 a aba não dizia a versão. Para que ela mostre o aviso, a
consulta do convite lhe responde que a mesa está aberta.

O gerador faz uma busca em feixe, casa a casa. Como ela ocupa um núcleo por mais de 100 ms, roda numa thread
só dela (`words/generator.rs`), uma rodada por vez, e o outro núcleo da VPS fica para quem está jogando. Se nenhuma
tentativa fecha, quem é anfitrião recebe um erro e pode tentar de novo.

As dicas ficam na memória, e o Postgres só diz, a cada rodada, o que as pessoas da mesa já viram. O que alguém editar à mão
no banco vale em até 5 minutos, quando a memória é relida.

## Cliente

- **`game/store.ts`** guarda o estado, em Zustand, e `apply` é o único lugar que transforma mensagem do servidor em
  estado.
- **`game/net.ts`** abre a conexão, reconecta e envia. **`game/keys.ts`** e a tela traduzem tecla e toque nas
  ações de **`game/play.ts`**.
- **`game/fx.ts`** avisa a cena e o som do que é momentâneo (uma peça que pousa, um erro) e não faz parte do estado.
- **`ui/`** e **`scene/`** leem o estado e chamam `game/`. O `game/` não importa nenhuma das duas.

Dois comportamentos surpreendem quem chega:

- **A letra aparece antes de o servidor responder.** `markPending` conta as letras enviadas para que o eco delas não
  desfaça uma mais nova.
- **A conferência segura mensagens.** Enquanto o resultado é mostrado palavra por palavra, o que estragaria a surpresa
  (`SPOILERS`, em `store.ts`) espera numa fila e só depois é aplicado.

## Caminho de uma partida

```mermaid
sequenceDiagram
    participant A as Ana (anfitriã)
    participant S as Servidor
    participant B as Bia
    A->>S: join
    S-->>A: welcome (mesa, lugar, servidores de voz)
    B->>S: join com o código
    S-->>B: welcome
    S-->>A: player (Bia sentou)
    Note over S: 1 s sem mudanças: sorteia palavras e monta todas as páginas
    A->>S: start
    S-->>A: dealing
    S-->>B: dealing
    Note over S: usa a rodada pronta, ou espera por ela
    S-->>A: game (só a primeira página, sem respostas)
    S-->>B: game
    B->>S: set (casa, letra)
    S-->>A: cell
    S-->>B: cell (eco)
    A->>S: check
    S-->>B: vote
    B->>S: check
    S-->>A: verdict
    S-->>B: verdict
    Note over S: página completa: page. A última: finished, e grava o histórico
```

O que chega a uma pessoa chega a todas; o diagrama mostra só parte dos envios.

## Protocolo

As mensagens são JSON com o tipo em `t`. A lista completa são as uniões `ClientMsg` e `ServerMsg`, em
[`packages/shared/src/index.ts`](../packages/shared/src/index.ts).

- O `welcome` traz a mesa inteira. Depois dele chegam só as mudanças.
- As casas são numeradas em sequência por toda a rodada, passando de uma grade para a outra (`GridView.at`).
- `join` e `leave` são tratados fora da `Room`, em `tables.rs` e `table.rs`, e o resto, em `Room::handle`.
- O token do `welcome` é o que devolve o lugar a quem reconecta. Quem o tem ocupa o lugar: não o registre em log.
- `check` e `open` abrem ou apoiam um voto da mesa, e o `vote` diz qual pelo campo `word`. A palavra aberta chega como um
  `verdict` com `opened`.
- O `rate` não tem resposta nem vai para os outros: a opinião sobre a dica só chega ao banco.
- O `person` do `join` é o código do navegador, que diz ao sorteio o que a pessoa já viu. Fica em `Table`: `Room` não o
  conhece, e ele não vai para os outros nem para o log.
- Mensagem inválida é ignorada, sem resposta. Mensagens demais fecham a conexão com o código 4008, e abrir o mesmo lugar
  em outra janela fecha a antiga com o 4001.

### Acrescentar uma mensagem

1. Declare-a em `ClientMsg` ou `ServerMsg`, em `packages/shared`, e no espelho delas, em `apps/server/src/contract.rs`.
   Junte um exemplo com todos os campos em `packages/shared/test/messages.ts`: o `pnpm check` o confere contra os tipos do cliente,
   e o `pnpm cargo test`, contra o servidor. Um campo novo também entra lá.
2. Se vem do cliente, trate-a em `Room::handle`. O tipo só garante a forma: valide os limites, a fase e quem pode pedir.
3. Se vai para o cliente, trate-a em `apply`, no `store.ts`. Ela entrega o resultado da conferência antes da hora? Entra
   em `SPOILERS`.
4. Se é estado da mesa, ponha-o também em `RoomView` ou `GameView`, ou quem reconecta fica sem ele.
5. Teste a regra em `apps/server/src/room/tests` e o efeito na tela em `apps/web/test`.
