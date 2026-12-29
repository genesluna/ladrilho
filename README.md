https://github.com/user-attachments/assets/7c3baa43-c2c7-4cf7-9b20-89af93e5f3f9

# Ladrilho

As clássicas palavras cruzadas das revistas brasileiras, agora para resolver **a muitas mãos**.
Até 12 pessoas jogam juntas na mesma grade, com voz e chat direto no navegador.

É como abrir a revista no meio da mesa e dar a cada amigo um lápis de uma cor diferente.
Sabe aquela palavra que você deixou em branco? Alguém ali jura que sabe.

**[Jogar agora](https://ladrilho.genesluna.dev)** · Sem cadastro. Escolha seu bicho, abra uma mesa e mande o convite.

## Quantas dessas você acerta?

| Dica | Letras |
| --- | ---: |
| Vento frito na feira | 6 |
| Nota que tira o carro da vaga | 2 |
| Fígado com educação francesa | 4 |
| Suaviza a luz, o café e o Instagram | 6 |
| Coleção em que o primeiro é o zero | 5 |

<details>
<summary>Ver as respostas</summary>

Pastel, ré, patê, filtro e array.

</details>

São 18 temas, de Filosofia a Cozinha, de Cinema a Código. Na dúvida, escolha **Mistura**, que tem um pouco de tudo.
O Ladrilho lembra o que cada pessoa já viu e dá preferência a palavras e dicas novas para a mesa.

## Como se joga

1. **Monte a rodada.** Quem abre a mesa escolhe os temas, a dificuldade e de uma a quatro páginas. Também pode
   escolher o cenário, da praia à biblioteca, passando pelo boteco.
2. **Dê seu palpite.** A dica fica dentro da casa e a seta mostra onde escrever. Todo mundo escreve ao mesmo tempo
   e pode até apagar o palpite dos outros. Discutir faz parte.
3. **Peça a conferência.** Ninguém sabe se acertou até a maioria topar conferir ou a página encher. Aí a mesa
   acompanha o resultado, palavra por palavra. A certa fica na cor de quem acertou. Na errada, o chat entrega
   quem jurava que era aquilo.
4. **Vire a página.** A próxima só abre quando todas as palavras da atual estão resolvidas. Travou? Dá para revelar
   uma letra ou votar para ver a resposta.

O jogo é cooperativo, mas os pontos são individuais. E tem um ranking para quem gosta de lembrar os amigos disso.

## Desenvolvimento

Precisa de Node 26.13 ou mais novo e do Docker, em que rodam o servidor e o banco: não é preciso instalar Rust nem
Postgres. O pnpm vem pelo corepack, que o Node não traz mais.

```sh
npm install -g corepack
corepack enable
pnpm install
pnpm dev
```

Abra <http://localhost:5173>. O servidor fica na porta 3001, e o Vite repassa `/ws` e `/api` para ele. Na primeira vez, ele
demora uns dois minutos para compilar. Depois, ao salvar um arquivo em `apps/server/src`, é refeito sozinho em cerca de
meio minuto, e as mesas abertas se perdem.

O banco é só do desenvolvimento e continua entre uma vez e outra. Para recomeçar do zero:
`docker compose -f apps/server/compose.yaml down -v`.

O servidor e as ferramentas das palavras são em Rust e rodam no Docker: não é preciso instalar o Rust.

Para jogar com mais gente na mesma máquina, abra o convite em outras abas: cada aba é um jogador.
Não use "duplicar aba", que copia a sessão e toma o lugar da original.

## Testes

```sh
pnpm format                               # formata o código com o Prettier
pnpm lint                                 # erros que os tipos não pegam
pnpm check                                # tipos
pnpm test                                 # o cliente
pnpm cargo test                           # o servidor e as dicas: regras da mesa, sorteio, gerador e banco
pnpm words check                          # confere as dicas; aceita nomes de temas
```

Em `e2e/` há roteiros de Playwright que abrem o jogo no Chrome instalado e fotografam as telas.
Com `pnpm dev` rodando: `cd e2e && node shots.mjs <pasta que já existe>`.

## Produção com Docker

```sh
cp .env.example .env      # defina POSTGRES_PASSWORD
docker compose up -d --build
```

O jogo fica em <http://localhost:3001>, só para a própria máquina (`APP_BIND` muda isso). As migrações
e a carga das palavras rodam sozinhas quando o servidor sobe. As variáveis estão explicadas em
[.env.example](.env.example).

As mesas vivem na memória do processo. Por isso, **rode uma única instância** e saiba que atualizar ou
reiniciar o servidor encerra as partidas em andamento. O ranking e as palavras ficam no Postgres.

Sem o compose, a imagem só precisa de `DATABASE_URL`. Ela escuta na porta 3001 e responde em `/health`.

### HTTPS

Fora do `localhost`, o navegador só libera o microfone em HTTPS. O perfil `https` sobe um Caddy, que
cuida do certificado:

1. aponte o DNS do domínio para o servidor;
2. libere as portas 80 e 443 (TCP) e 443 (UDP) no firewall da máquina e no do provedor;
3. defina `DOMAIN` no `.env` e rode `docker compose --profile https up -d`.

Se já houver um proxy na frente, ele precisa repassar WebSocket em `/ws`.

### Voz e TURN

A voz vai direto de um navegador para o outro (WebRTC); o servidor só apresenta as pessoas. Em redes
corporativas e em parte das redes móveis essa conexão direta é bloqueada, e aí é preciso um TURN, que
retransmite o áudio. Com o [coturn](https://github.com/coturn/coturn), numa máquina com IP público:

```sh
docker run -d --name turn --restart unless-stopped --network host coturn/coturn \
  -n --lt-cred-mech --fingerprint --no-cli --realm=ladrilho \
  --user=ladrilho:UMA_CREDENCIAL_SO_PARA_ISSO \
  --external-ip=IP_PUBLICO --min-port=49160 --max-port=49200
```

Libere 3478 (TCP e UDP) e 49160 a 49200 (UDP), e preencha `TURN_URL`, `TURN_USERNAME` e
`TURN_CREDENTIAL` no `.env`. A credencial chega ao navegador de quem entra numa mesa: não reaproveite
outra senha.

### Publicar a imagem para arm64

O Rust compila para a outra arquitetura sem emulação:

```sh
docker buildx build --platform linux/arm64 -t registro.exemplo.com/ladrilho:1.0 --push .
```

Para servir também a amd64, use `--platform linux/arm64,linux/amd64`. No servidor, defina
`APP_IMAGE=registro.exemplo.com/ladrilho:1.0` no `.env` e rode:

```sh
docker compose pull && docker compose up -d --no-build
```

Se usa o perfil `https`, inclua `--profile https` nos dois comandos.

### Deploy automático

O trabalho se junta na `dev`, o branch padrão, que passa pelos testes sem publicar nada. Cada PR entra nela por *squash*,
e o título do PR vira o do commit. O caminho até o ar tem dois passos:

1. **PR da `dev` para a `main`**, que só aceita *merge commit*. Ainda não publica: o
   [Release Please](https://github.com/googleapis/release-please) abre, ou atualiza, um PR com a próxima versão e a lista
   do que mudou, montada pelos [títulos dos commits](docs/CONTRIBUTING.md#commits).
2. **PR do Release Please.** Juntá-lo atualiza o `CHANGELOG.md`, cria a versão no GitHub e faz o deploy.

Mudança que não gera versão, como `docs` ou `chore`, espera a próxima. Para publicar sem versão nova, rode o workflow
*CI* pela aba *Actions*, no branch `main`.

O deploy passa pelos testes dos dois lados, constrói a imagem do servidor em Rust com o cliente dentro e vai para
<https://ladrilho.genesluna.dev>, pelo [workflow](.github/workflows/ci.yml) e pelo [job do Nomad](deploy/nomad.hcl). A versão
nova só assume quando responde em `/health`; se não responder, a atual continua. A troca encerra as partidas em andamento.

Durante a troca, as duas versões usam o mesmo banco por alguns segundos, e a antiga continua com ele se a nova
falhar. Por isso, uma migração só acrescenta: apagar ou renomear fica para um deploy seguinte.

O Release Please depende de *Settings → Actions → General → Allow GitHub Actions to create and approve pull requests*.

### O que acharam das dicas

As dicas que travaram uma mesa ou receberam voto ruim, das piores para as melhores, com os temas que as
mesas pediram em cada voto e em quantos navegadores cada dica apareceu:

```sh
pnpm votes                                   # banco de desenvolvimento, com o `pnpm dev` rodando
docker compose exec app ladrilho-server votes   # no servidor
```

### Backup do Postgres

No servidor, na pasta do projeto:

```sh
# salvar
docker compose exec -T db pg_dump -U ladrilho -Fc ladrilho > ladrilho-$(date +%F).dump

# restaurar: substitui os dados atuais
docker compose stop app
docker compose exec -T db pg_restore -U ladrilho -d ladrilho --clean --if-exists --single-transaction < ladrilho-AAAA-MM-DD.dump
docker compose start app
```

`docker compose down` preserva os dados; `docker compose down -v` apaga o banco.

## Estrutura

| Pasta | O que é |
| --- | --- |
| `apps/web` | Cliente: Vite, React e three.js |
| `apps/server` | Servidor em Rust: WebSocket, regras da mesa, gerador das grades, Postgres; em produção também entrega o cliente ([README](apps/server/README.md)) |
| `words` | Banco de palavras, um arquivo por tema ([guia](words/GUIA.md)) |
| `packages/shared` | Protocolo e constantes comuns ao cliente e ao servidor |
| `e2e` | Roteiros de Playwright |
| `deploy` | Configuração do Caddy e job do Nomad |
| `docs` | Documentação para quem contribui |

## Contribuir

Comece por [CONTRIBUTING.md](docs/CONTRIBUTING.md). Os outros documentos são para consulta:

| Documento | Responde |
| --- | --- |
| [SPECS.md](docs/SPECS.md) | O que o jogo faz: mesa, conferência, pontos, sorteio das palavras, cenários |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Como as partes se encaixam e por quê |
| [DATABASE.md](docs/DATABASE.md) | Tabelas, relações e migrações |
| [CONVENTIONS.md](docs/CONVENTIONS.md) | Nomes, idioma, datas e testes |
| [AGENTS.md](AGENTS.md) | Regras que nenhuma mudança pode quebrar, e instruções para agentes de código |

## Licença

Copyright (C) 2026 Genes Luna. O Ladrilho é software livre, sob a [GNU AGPL, versão 3](LICENSE): dá para usar, estudar,
mudar e redistribuir. Quem distribui uma versão modificada, ou a deixa no ar para outras pessoas jogarem, precisa oferecer
a elas o código dessa versão, sob a mesma licença.

O que veio de fora mantém a licença própria:

| O quê | De onde | Licença |
| --- | --- | --- |
| Figuras dos bichos | [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), da Microsoft | [MIT](apps/web/public/avatars/LICENSE.txt) |
| Som do lápis | "Pencil Sounds", do OpenGameArt | CC0 |
| Fontes | Figtree, Barlow Condensed, Patrick Hand e Young Serif, pelo Fontsource | SIL OFL 1.1 |
