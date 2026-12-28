# Specs do jogo

O que o Ladrilho faz e com que números. As regras que nenhuma mudança pode quebrar estão no
[AGENTS.md](../AGENTS.md#regras-de-jogo-inquebráveis); aqui está o resto do comportamento. Como o código se organiza
para fazer isso está em [ARCHITECTURE.md](ARCHITECTURE.md).

Mudou uma regra ou um número? Atualize este arquivo no mesmo PR.

## Mesa

- Quem abre a mesa recebe um código de 4 letras, sem `I`, `O`, `W` nem `Y`, e manda o convite (`?mesa=CÓDIGO`).
- Cabem 12 pessoas (`MAX_PLAYERS`). Dá para entrar com a partida em andamento: a pessoa recebe a grade como está.
- Cada pessoa tem nome (até 16 caracteres), cor e bicho. Cor e bicho são únicos na mesa e só mudam fora da partida.
- A primeira pessoa é a anfitriã. Se ela cai ou sai, o papel passa para a próxima que estiver conectada, e não
  volta quando ela reconecta. Se não sobrou ninguém conectado, fica com quem chegar primeiro.
- Só quem é anfitrião muda as opções, começa a partida e leva a mesa de volta à sala de espera.

| Opção | Valores | Padrão |
| --- | --- | --- |
| Temas | um ou mais de `THEMES`, um a um ou a categoria inteira; a Mistura anula os outros | Mistura |
| Páginas | de 1 a 4, cada uma inteira ou dividida | uma inteira e uma dividida |
| Dificuldade | Leve, Médio ou Difícil | Médio |
| Cenário | um de `SCENERIES` ou automático | automático |
| Revelar letras | permitido ou não | permitido |
| Ver a resposta | permitido ou não | permitido |

### Fases

```mermaid
stateDiagram-v2
    [*] --> lobby
    lobby --> playing: start
    playing --> finished: última página completa
    playing --> lobby: lobby
    finished --> playing: start
    finished --> lobby: lobby
```

### Queda e volta

Quem perde a conexão mantém o lugar e os pontos por um tempo, que depende da fase (`grace`, em `table.rs`):

| Fase | Tempo para voltar |
| --- | --- |
| Sala de espera | 25 segundos |
| Partida | 5 minutos |
| Fim de jogo | 1 minuto |

Abrir o mesmo lugar em outra janela derruba a anterior. A mesa vazia some depois de 10 minutos, e todas somem quando o
servidor reinicia.

## Rodada

| Página | Grades | Casas de cada grade | Letras reveladas a que dá direito |
| --- | --- | --- | --- |
| Inteira | 1 | 11 × 15 | 3 |
| Dividida | 2 | 11 × 7 | 4 (2 por grade) |

- Todas as grades são montadas no começo, mas as páginas abrem uma por vez, quando a atual está toda confirmada.
- Cada grade começa de um destes jeitos, sorteados por igual. O segundo só existe na folha inteira: na dividida, ele deixaria
  letras demais sem cruzamento.
  1. dica no canto, uma palavra em pé ao lado e uma deitada embaixo;
  2. o inverso: dica no canto, uma palavra deitada pela primeira linha e uma em pé pela primeira coluna, de 3 ou 4 letras;
  3. uma palavra deitada, de 3 ou 4 letras, que nasce no próprio canto;
  4. uma palavra em pé, de 3 ou 4 letras, que nasce no próprio canto.
- Toda palavra cruza com ao menos uma outra. As que seguem pela borda, nos três últimos, cruzam pela última letra, onde nasce
  outra palavra. Os níveis delas saem em proporção parecida com a do resto da grade.
- Quando a casa antes da primeira letra não existe ou já é letra, a dica fica do outro lado, com uma seta que volta: embaixo da
  deitada, à direita da que está em pé.
- As letras reveladas de cada página se somam às que sobraram. São da mesa, não de cada pessoa.
- A letra revelada trava a casa e não rende pontos.
- Todo mundo escreve na mesma grade, com o lápis da sua cor, e pode apagar ou trocar a letra dos outros até a casa
  travar.
- A letra revelada fica branca mesmo depois da conferência, sem a cor de quem acertou a palavra.
- A casa trava quando a letra é revelada ou quando uma palavra que passa por ela é confirmada ou aberta pela mesa.
- Revelar uma letra e pedir a resposta não têm volta: o botão pede um segundo toque em até 4 segundos (`SURE_MS`).

## Conferência

É a única hora em que o jogo diz o que está certo. Ela julga as palavras completas ainda não confirmadas, menos as que a
conferência anterior derrubou e em que ninguém mexeu.

- **Por voto:** alguém pede, e ela acontece quando mais da metade de quem está conectado concorda. O pedido vale por 30
  segundos (`VOTE_MS`), e a maioria é recontada se alguém cai ou sai.
- **Sozinha:** com todas as casas das páginas abertas preenchidas, ela acontece depois de 4 segundos (`FULL_MS`). Trocar
  uma letra nesse meio-tempo recomeça a contagem, e apagar a cancela.

A palavra certa trava, com a cor de quem a resolveu. A errada fica marcada até alguém mexer nela, e o chat conta quem
jurava que era aquilo. A mesa inteira assiste ao resultado, uma palavra por vez; enquanto isso ninguém escreve.

### Ver a resposta

É a saída para a palavra em que a mesa travou: sem ela, uma dica ruim impediria a rodada de terminar.

- Alguém pede a resposta de uma palavra, e ela abre quando mais da metade de quem está conectado concorda, com os mesmos 30
  segundos da conferência. Sozinha na mesa, a pessoa não espera ninguém.
- Se a grade já estava cheia, a pausa da conferência automática só começa depois que a mesa vê a resposta (`OPENING_MS`).
- Só há um voto por vez. Enquanto ele corre, pedir a conferência ou outra palavra não faz nada; se a grade enche, a
  conferência automática toma o lugar dele.
- A resposta entra na grade, trava e fica com veios dourados. **Ninguém pontua por ela**, nem conta como erro.
- Nas palavras que a cruzam, as letras que a mesa abriu valem como reveladas. A que já estava certa continua de quem a
  escreveu.
- Com a opção desligada, uma palavra que ninguém acerte trava a rodada.

### Pontos

- **Dono do palpite:** quem escreveu mais letras da palavra. No empate, a pessoa cuja primeira letra vem depois na
  palavra.
- O dono ganha 10 pontos por letra da palavra, menos as reveladas, inclusive pelas que outra pessoa escreveu.
- Cada outra pessoa que escreveu letras dela ganha 5 pontos por letra, como assistência.
- O palpite errado não tira pontos. Conta como erro do dono.

## Opinião sobre as dicas

- Quando a mesa vê uma resposta, cada pessoa pode dizer se a dica era boa ou ruim e, se ruim, por quê: confusa, errada ou fora
  do tema.
- No fim da rodada a pergunta volta para as palavras abertas e, até completar três, para as que mais deram trabalho: palpites
  errados, letras reveladas e pedidos de ajuda. Um botão mostra todas as outras.
- Só dá para votar em palavra já resolvida. O voto não vale pontos, ninguém na mesa o vê, e votar de novo troca o anterior. Só o
  voto sem motivo não apaga um motivo já dado, nem numa partida seguinte.
- Quem vota sem conexão não perde o voto: ele vai quando ela volta, se a rodada ainda for a mesma.
- Só as primeiras 48 pessoas diferentes de cada mesa têm o voto gravado (`LATE`), pelo mesmo motivo do rodízio.
- `pnpm votes`, com o `pnpm dev` rodando, lista as dicas a rever: em quantos navegadores cada uma apareceu e, em cada opinião, os
  temas que as mesas pediram. A resposta pedida pela mesa só é contada, sem o tema. A dica que foi reescrita ou saiu do arquivo some
  da lista.

## Ranking

- É o acumulado de todas as partidas terminadas, com as 50 maiores pontuações. A partida abandonada não conta.
- A pessoa é reconhecida pelo nome, sem acento nem maiúscula: "Ana", "ana" e "Aná" são a mesma. Não há conta nem senha.
- A cor e o bicho mostrados são os da última partida.
- Vence quem tem mais pontos. O empate no topo vale para todos, e jogar sozinho não conta como vitória.
- No ranking por tema valem os pontos, as palavras e os erros nas palavras dele, mas as vitórias são as gerais.

## Chat e voz

- As mensagens têm até 240 caracteres. A mesa guarda as últimas 80, e quem chega as recebe.
- Pedir ajuda com uma palavra avisa a mesa e a destaca na grade.
- A voz vai direto de um navegador para o outro. Quem não tem microfone, ou não o libera, entra só para ouvir.

## Palavras

Como escrever respostas e dicas está em [GUIA.md](../words/GUIA.md). Aqui está como elas são sorteadas, em
`Bank::draw`, no servidor.

### Origem

Ao subir, o servidor alinha o banco com os arquivos `words/*.txt`. O que saiu do arquivo é desativado, não
apagado, e linhas com `origin = 'manual'` nunca são sobrescritas.

Um tema novo precisa do arquivo `<id>.txt` e de um item em `THEMES`, em `packages/shared`.

### Temas

As palavras dos temas pedidos têm preferência, e as demais fecham os cruzamentos. A mesa escolhe quantos temas quiser.
Um terceiro tema enche mais a grade de temas marcados, mas tira lugar dos outros dois: Código + Qualidade ocupa 49% dela
sozinho e 37% com Design ou Projetos junto. Para um tema aparecer mais, escreva respostas curtas dele.

"Marcar todos" marca a categoria inteira num toque. Numa rodada por semana, no médio, um tema sozinho ocupa de 26% a 36% da
grade; Mundo e gente inteira, 48%, e as outras três categorias, 62% ou 63%. A repetição de dicas não cai com isso.

A Mistura prefere um terço de palavras do ofício (Código, Qualidade, Design e Projetos).

### Dificuldade

Cada par de resposta e dica tem um nível de 1 a 3. A dificuldade da partida pesa os níveis pela tabela `FIT`:

| Partida | Palavra de nível 1 | Nível 2 | Nível 3 |
| --- | --- | --- | --- |
| Leve | 5 | 0 | não entra |
| Médio | 0 | 3 | 1 |
| Difícil | 0 | 4 | 8 |

Mexeu nela ou nos níveis? Compare o `levels` de antes e depois: peso demais expulsa as palavras do tema.

### Rodízio

- **O descanso é de quem joga, não do servidor.** Só se cansa a palavra que alguém sentado à mesa já viu, mesmo que tenha
  sido em outra. A partida de desconhecidos não gasta as palavras de ninguém.
- Essa palavra perde preferência e a recupera em 60 dias, a que saiu há mais tempo antes da mais recente (`TIRED`,
  `REST_DAYS` e `HALF`). Se várias pessoas a viram, conta a vez mais recente.
- Não há login: cada navegador guarda um código aleatório (`ladrilho.pessoa`) e o envia ao entrar. Trocar de aparelho, abrir
  uma aba anônima ou limpar os dados começa outro, sem passado; o que os demais da mesa viram continua valendo.
- **Nada é retirado do sorteio.** Sem as curtas, nenhuma grade fecha, e tirar à força as que saíram há pouco já deixou
  grades sem fechar.
- Por isso as de até 5 letras aceitam várias dicas, e o sorteio compara as que a dificuldade permite. A que saiu há menos
  de 60 dias perde para qualquer uma que a mesa não viu ou que já descansou.
- Entre as demais, contam o peso do nível (`FIT`), o bônus de quem é do tema pedido (`ON_THEME`) e o tempo desde a última
  saída. Com o mesmo nível e o mesmo bônus, a inédita passa na frente (`SEEN`) e, entre as vistas, a que saiu há mais tempo.
  Uma dica bem mais adequada à dificuldade pode ganhar da inédita e da dica do tema. A Mistura não dá bônus de tema.
- Conta como saída a página que abriu, e só para quem a recebeu. As palavras de uma página que a mesa não chegou a ver
  não se cansam. Para quem entra no meio ou volta de uma queda de conexão, contam as páginas já abertas. Quem perdeu
  uma rodada inteira não a viu.
- Só as primeiras 48 pessoas diferentes que entram com a rodada em andamento têm registradas as páginas que já
  estavam abertas (`LATE`), contadas na vida toda da mesa. As páginas seguintes contam para todas. O código vem do
  navegador, e trocá-lo em laço encheria o banco.
- O que saiu antes de existir esse código foi gravado para o servidor inteiro e ainda cansa para todos, até completar 60
  dias. Veja [DATABASE.md](DATABASE.md).

Mexeu no rodízio ou no custo das palavras de duas e de três letras ou da letra sem cruzamento (`TINY_COST`,
`SHORT_COST` e `LONE_COST`, no gerador)? Compare o
`repeat` de antes e depois. Acrescentou muitas curtas? Compare também: resposta nova ainda não saiu, o rodízio a
prefere, e a grade passa a usar mais palavras pequenas.

O último número do `repeat` são as horas entre as rodadas, e o resultado muda muito com ele, porque o descanso é contado em
dias. Compare ao menos `2` (várias partidas numa noite) e `168` (uma por semana). Olhe três coisas juntas: quantas
palavras voltam em até 5 rodadas, quantas dessas trazem uma dica já vista, e quanto do tema resta nas últimas rodadas.
O sorteio é aleatório: diferença pequena entre duas execuções não quer dizer nada.

### A melhor de cinco

Para cada lugar da rodada, o servidor monta cinco grades (`GRIDS`) e fica com a de maior nota. A nota sobe com palavra longa, do tema,
descansada e no nível pedido, e desce com as de duas e três letras, com as casas de dica e com as letras que não cruzam. Só a escolhida vai
para a mesa.
As cinco começam do mesmo jeito: se cada uma tivesse o seu, o que costuma dar nota maior sairia mais que os outros.

Cada letra sem cruzamento custa `LONE_COST`, no gerador. Com ele em 8, na Mistura e no médio, cruzam em média 86% das letras da
folha inteira e 82% das da dividida, ou 81% quando ela começa com uma palavra na borda. Com 4, seriam 85%, 80% e 79%, com uma
resposta de duas letras a menos por rodada.

Se alguém de outra mesa já clicou e espera na fila, o servidor para de comparar e fica com a melhor que já tem: a espera pesa
mais que uma grade um pouco melhor. Em 60 rodadas de três grades, no médio e sem histórico:

| Grades por lugar | Respostas de duas letras | Palavras do tema ou preferidas da Mistura |
| --- | --- | --- |
| 1 | 11,8 | 79,8 de 114 |
| 3 | 9,9 | 83,2 de 114 |
| 5 | 8,7 | 83,2 de 113 |

A repetição também cai, porque a grade com palavra cansada tem nota menor. Em 20 rodadas de Código, Qualidade e Projetos, no médio,
média de seis execuções:

| | Várias numa noite, 1 grade | 5 grades | Uma por semana, 1 grade | 5 grades |
| --- | --- | --- | --- | --- |
| Palavras que voltam em até 5 rodadas | 38 | 14 | 49 | 20 |
| Dessas, com dica já vista | 4 | 2 | 5 | 3 |
| Palavras do tema, nas 5 últimas rodadas | 36% | 36% | 50% | 55% |

Para refazer as contas com três, o número de grades é o último argumento: `bench 60 3` e `repeat dev+qa+gestao 2 20 168 3`.

### A rodada adiantada

A rodada é montada enquanto a mesa se prepara, na sala de espera e no resultado, para o clique em começar não esperar por ela:

- Ela só começa a ser montada quando a mesa fica 1 segundo (`PAUSE`) sem mudar os temas, as páginas, o nível nem as pessoas.
- Mudou alguma dessas coisas, ela é descartada, e outra é montada para a mesa como ficou.
- Pronta há mais de 10 minutos (`FRESH`), ela não serve mais, porque o grupo pode ter jogado em outra mesa. O clique monta outra.
- O clique no meio da montagem não recomeça nada: a rodada passa à frente das que ninguém pediu ainda.
- Na VPS, com a rodada pronta, a partida abre em 1 a 2 ms depois do clique, e não em 0,5 a 0,8 s. Com dez mesas prontas, a
  última abre em 9 ms, e não em 2,3 s.
- Ninguém na mesa fica sabendo que ela existe. As palavras dela só contam como vistas quando a página abre.

## Cenários

O cenário muda só o que está em volta das peças e nunca reage ao que se escreve na grade. A exceção é a Revista,
descrita abaixo, em que mudam também a letra e o som. A tela inicial é sempre a da Madeira, sem objetos.

A mesa escolhe o cenário na sala de espera. No automático, o servidor sorteia entre os que têm mais temas marcados, ou
entre todos, se nenhum tema marcado tem cenário (`sceneryOf`). O sorteio muda de uma partida para a outra, nunca
durante.

### Criar um cenário

Um cenário novo precisa de:

1. um item em `SCENERIES`, em `packages/shared`;
2. a aparência em `LOOKS`, em `apps/web/src/scene/scenery.ts`;
3. no `styles.css`, as cores `--ground` e `--cast` e a amostra `.swatch`.

Os objetos em volta das grades são opcionais: modelos em `props.tsx` (os da Biblioteca, em `library.tsx`, os do Ateliê,
em `studio.tsx`, os do Laboratório, em `lab.tsx`, e os do Palco, em `stage.tsx`) e lugares em `Decor.tsx`.

O `cover` diz do que é feito o tabuleiro:

- `book` é a capa de um livro, com a lombada em `Decor.tsx`;
- `tin`, uma lata esmaltada;
- `steel`, uma chapa de aço com régua;
- `marquee`, um letreiro de lâmpadas;
- `paper`, uma folha impressa. As páginas saem de `newsprint.ts`, e a letra é escrita à mão na casa, em `wellMaterial`:
  a lápis no palpite e a caneta, com a casa tingida, depois da conferência. O som também muda:
  `public/sounds/pencil.flac`, recortado em `sound.ts`.

A moldura é desenhada em `boardMaterial`, e o acabamento está em `FINISH`, em `Boards.tsx`.

Confira com `node scenery.mjs <pasta> <id>`, dentro de `e2e`, que fotografa as doze cores no computador e no celular.
