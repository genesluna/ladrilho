# Como contribuir

O que faz o Ladrilho ser bom ou ruim é a **qualidade das palavras e das dicas**. É o nosso diferencial, e por isso a
contribuição que mais vale é uma boa dica.

Dica nova, correção de bug, cenário, documentação: tudo é bem-vindo. Para mudanças grandes ou de regra do jogo,
[abra uma issue](https://github.com/genesluna/ladrilho/issues) antes, para combinar o rumo.

## Preparar

Siga [Desenvolvimento](../README.md#desenvolvimento), no README. O servidor e o banco rodam no Docker: não é preciso instalar
Rust nem Postgres. Para escrever palavras e dicas, nem o Docker é preciso.

Sem permissão de escrita no repositório? Faça um fork, clone-o e ligue o original:

```sh
git remote add upstream https://github.com/genesluna/ladrilho.git
git fetch upstream
```

## O que ler

Leia antes as [regras de jogo inquebráveis](../AGENTS.md#regras-de-jogo-inquebráveis): são curtas e valem para tudo.

| Você quer | Leia |
| --- | --- |
| Escrever ou corrigir palavras e dicas | [GUIA.md](../apps/nest-server/words/GUIA.md) |
| Mudar uma regra, a dificuldade ou o sorteio | [SPECS.md](SPECS.md) |
| Criar um cenário | [SPECS.md, em Cenários](SPECS.md#cenários) |
| Entender o código ou criar uma mensagem | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Mexer no servidor | [README.md](../apps/server-rust/README.md) dele |
| Entender o Rust daqui vindo do NestJS | [RUST.md](RUST.md) |
| Mexer no banco | [DATABASE.md](DATABASE.md) |
| Saber como nomear, testar e tratar datas | [CONVENTIONS.md](CONVENTIONS.md) |
| Publicar uma versão ou cuidar do servidor | [README.md](../README.md#produção-com-docker) |

Palavras e dicas são o melhor começo: não exigem programar, e o comando `words` confere o que você escreveu. Passar nele é o
mínimo: a dica precisa estar no nível das [melhores que já temos](../apps/nest-server/words/GUIA.md#a-régua-da-releitura).

## Da mudança ao PR

1. Crie um branch a partir da `dev`, com um nome curto: `cenario-sorteado`. No fork, parta da `upstream/dev`.
2. Faça a mudança com os testes dela. Mudou o comportamento, uma tabela ou uma convenção? Atualize o documento junto.
3. Formate o código e rode o linter, os tipos e os testes:

   ```sh
   pnpm format
   pnpm lint
   pnpm check
   pnpm test
   ```

   Mexeu no servidor? Faça o mesmo com o Rust:

   ```sh
   pnpm cargo fmt
   pnpm cargo clippy --all-targets
   pnpm cargo test
   ```

4. Mexeu nas palavras, no gerador ou no sorteio? Compare também as medidas da tabela abaixo.
5. Faça o commit e, se puder, rode o quality gate, que mede só o que está commitado:

   ```sh
   pnpm qg                            # no fork: QG_TARGET=upstream/dev pnpm qg
   ```

   No Windows, use o Git Bash. A parte de segurança precisa do Docker; sem ele, deixe essa para o CI.
6. Abra o PR para a **`dev`**, nunca para a `main`. Conte o que mudou e como você conferiu, com foto se mudou a tela.

| Mexeu em | Compare antes e depois |
| --- | --- |
| Palavras e dicas | `pnpm --filter @ladrilho/nest-server words <tema>` não aponta problemas, nem `words:new` |
| Níveis ou tabela `FIT` | `pnpm --filter @ladrilho/nest-server levels dev qa` |
| Rodízio, custo das curtas ou muitas curtas novas | `pnpm --filter @ladrilho/nest-server repeat dev+qa+gestao 2 20 2` e `… 168` (horas entre rodadas) |
| Gerador | `pnpm --filter @ladrilho/engine bench dev 11 15` |

As três últimas medem a cópia do sorteio e do gerador em TypeScript: mude os dois lados juntos.

## Commits

O PR entra na `dev` por *squash*, e o título dele vira o do commit. Esse título monta a lista de novidades e decide a
versão, pelo Release Please. O formato é o [Conventional Commits](https://www.conventionalcommits.org/pt-br), em
português: `feat: faz o teclado recolher`.

| Tipo | Para | Versão |
| --- | --- | --- |
| `feat` | novidade no jogo | sobe a do meio (0.1.0 → 0.2.0) |
| `fix` | correção no jogo | sobe a última (0.1.0 → 0.1.1) |
| `perf`, `revert` | desempenho e desfazer; também entram na lista de novidades | |
| `docs`, `test`, `refactor`, `build`, `ci`, `chore` | o que não muda o jogo | não gera |

- `feat` e `fix` são lidos por quem joga: diga o que mudou no jogo, não no código.
- `feat!` ou `BREAKING CHANGE:` no rodapé leva à versão 1.0.0 e, depois dela, à próxima inteira.
- As mensagens dos commits do branch vão para o corpo do *squash*. Elas não precisam seguir o formato, mas precisam
  fazer sentido.
- Não edite à mão o `CHANGELOG.md`, a versão do `package.json` da raiz nem o `.release-please-manifest.json`.

## Licença do que você envia

O Ladrilho está sob a [AGPL-3.0](../LICENSE), e a sua contribuição entra sob a mesma licença. Você continua com os
direitos sobre ela.

Envie só o que é seu ou o que tem licença compatível, como MIT, CC0 e, para fontes, OFL. Trouxe imagem, som ou fonte de
fora? Diga no PR de onde veio e acrescente à tabela da [licença, no README](../README.md#licença). Dica de cruzadas copiada
de revista ou de outro jogo não entra.

## O que acontece com o PR

Para entrar, ele precisa de uma aprovação e destas verificações:

| Verificação | O que confere |
| --- | --- |
| `testes` | no TypeScript: formatação, linter, tipos, testes e se as dicas novas repetem a ideia de outra |
| `titulo` | se o título segue o formato |
| `gate / quality-gate` | o servidor em Rust (formatação, clippy, testes e se a imagem sobe), code smells, duplicação e segurança bloqueiam; a cobertura só avisa |

No seu primeiro PR vindo de um fork, elas só rodam depois que alguém do projeto autoriza. Os detalhes do gate estão no
[README dele](../.github/quality-gate/README.md).

A mudança chega ao jogo na próxima versão, não na hora do merge: o caminho está em
[Deploy automático](../README.md#deploy-automático).

## Experimentar com várias pessoas

- **Abas:** abra `http://localhost:5173`, crie a mesa e abra o convite (`?mesa=CÓDIGO`) em outras abas. O lugar fica no
  `sessionStorage`, então cada aba é uma pessoa. Não duplique a aba: a cópia leva a sessão e toma o lugar da original.
  Fechou uma aba? A próxima que abrir em até 5 minutos volta ao lugar dela; use "Sair da mesa" para liberar. No celular,
  o lugar é sempre retomado, mesmo com o jogo antigo aberto.
- **Maioria:** a conferência pede mais da metade de quem está conectado. Com duas abas, as duas confirmam.
- **Celular na mesma rede:** `http://IP-DA-MÁQUINA:5173` funciona para jogar, mas sem microfone, que exige HTTPS fora do
  `localhost`.
- **Lugares preenchidos por script:** o Node já traz `WebSocket`. Conecte em `ws://localhost:3001/ws` e envie
  `{"t":"join","name":"Bia","color":1,"avatar":2,"code":"ABCD"}`; o jogador fica na mesa enquanto a conexão durar.
- **Estado no console:** em desenvolvimento, `window.ladrilho.useStore.getState()`.

### Roteiros

Ficam em `e2e/`, usam o Chrome instalado e precisam do `pnpm dev` rodando. Rode-os de dentro da pasta. A `<pasta>`
recebe as fotos e precisa já existir. A primeira linha de cada arquivo diz como usá-lo.

| Comando | O que faz |
| --- | --- |
| `node shots.mjs <pasta>` | joga uma partida com três pessoas e fotografa cada etapa |
| `node watch.mjs` | abre duas janelas visíveis e joga devagar uma rodada de duas páginas |
| `node pages.mjs <pasta>` | o mesmo sem janela, depressa, e fotografa a virada de página |
| `node verdict.mjs` | mostra só a conferência, em cerca de um minuto |
| `node pace.mjs` | cronometra a conferência |
| `node crowd.mjs <pasta>` | mesa cheia, com doze pessoas |
| `node voices.mjs` | doze pessoas na voz de uma vez |
| `node scenery.mjs <pasta> <id>` | fotografa um cenário com as doze cores, no computador e no celular |
| `node phone.mjs 360x640` | leitura das dicas e teclado que recolhe, num celular desse tamanho |
| `node pinch.mjs` | zoom com dois dedos |
| `node back.mjs` | botão de voltar e volta à mesma mesa depois de fechar o jogo |
