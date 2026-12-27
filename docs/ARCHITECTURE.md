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
    subgraph server["Servidor · apps/server"]
        gateway["GameGateway"] --> rooms["RoomsService"]
        rooms --> room["Room<br>regras da mesa"]
        rooms --> words["WordsService"]
        room --> engine["packages/engine<br>gerador das grades"]
    end
    game <-- "WebSocket /ws" --> gateway
    ui -- "HTTP /api" --> server
    words --> db[("Postgres")]
    game <-. "voz: WebRTC" .-> other["Outros navegadores"]
```

O `packages/shared` fica de fora do desenho porque os dois lados o usam: é o contrato entre eles, com as mensagens, as
constantes e a geometria da grade.

Em produção é um processo só: o servidor também entrega o cliente compilado.

## Decisões que explicam o resto

- **O servidor é a autoridade.** O cliente envia intenções ("pus um A na casa 12"), e o servidor valida e avisa a mesa.
  A solução nunca sai dele antes da hora, então nem quem abre o console do navegador consegue vê-la.
- **As mesas vivem na memória.** Isso deixa as regras simples e rápidas, mas obriga a rodar uma única instância, e
  reiniciar o servidor encerra as partidas. No Postgres ficam só as palavras e o histórico.
- **`Room` é pura.** Não importa NestJS, `ws` nem banco. Rede, sorteio das palavras, relógio e acaso entram por
  `RoomDeps`, e por isso os testes jogam partidas inteiras sem subir nada.
- **O áudio não passa pelo servidor.** A voz é uma malha WebRTC, cada navegador ligado a todos os outros. O servidor só
  repassa a negociação (`signal`), sem ler o conteúdo.

## Servidor

| Peça | Cuida de | Não sabe de |
| --- | --- | --- |
| `GameGateway` | conexões, limite de mensagens, leitura do JSON | mesas e regras |
| `RoomsService` | quem está em qual mesa, códigos, reconexão, servidores de voz | regras do jogo |
| `Room` | todas as regras de uma mesa | rede, NestJS e banco |
| `WordsService` | carga dos arquivos, sorteio, rodízio, votos nas dicas e ranking | mesas em andamento |
| `packages/engine` | montar uma grade com as palavras que recebe | todo o resto |

Os endereços HTTP estão em `main.ts`: `/health`, `/api/ranking` e `/api/mesa/:code`, que diz de quem é o convite.

O gerador faz uma busca em feixe, casa a casa. Como ela pode passar de um segundo, o servidor usa `generateSoftly`, que
devolve o controle a cada casa para as outras mesas continuarem andando. Se nenhuma tentativa fecha, quem é anfitrião
recebe um erro e pode tentar de novo.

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
    A->>S: start
    S-->>A: dealing
    S-->>B: dealing
    Note over S: sorteia palavras e monta todas as páginas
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
- `join` e `leave` são tratados em `RoomsService`, e o resto, em `Room.handle`.
- O token do `welcome` é o que devolve o lugar a quem reconecta. Quem o tem ocupa o lugar: não o registre em log.
- `check` e `open` abrem ou apoiam um voto da mesa, e o `vote` diz qual pelo campo `word`. A palavra aberta chega como um
  `verdict` com `opened`.
- O `rate` não tem resposta nem vai para os outros: a opinião sobre a dica só chega ao banco.
- O `person` do `join` é o código do navegador, que diz ao sorteio o que a pessoa já viu. Fica em `RoomsService`: `Room` não o
  conhece, e ele não vai para os outros nem para o log.
- Mensagem inválida é ignorada, sem resposta. Mensagens demais fecham a conexão com o código 4008, e abrir o mesmo lugar
  em outra janela fecha a antiga com o 4001.

### Acrescentar uma mensagem

1. Declare-a em `ClientMsg` ou `ServerMsg`.
2. Se vem do cliente, trate-a em `Room.handle`. O tipo não protege: valide cada campo, a fase e quem pode pedir.
3. Se vai para o cliente, trate-a em `apply`, no `store.ts`. Ela entrega o resultado da conferência antes da hora? Entra
   em `SPOILERS`.
4. Se é estado da mesa, ponha-o também em `RoomView` ou `GameView`, ou quem reconecta fica sem ele.
5. Teste a regra em `apps/server/test` e o efeito na tela em `apps/web/test`.
