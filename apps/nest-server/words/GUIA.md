# Como escrever o banco de palavras

**É aqui que o jogo fica bom ou ruim.** A pessoa volta pela dica que a fez rir, lembrar ou dizer "claro!", e desiste pela que
pareceu injusta, seca ou já vista. Este arquivo é o padrão do que mais importa no Ladrilho.

Um arquivo por tema, uma entrada por linha: `Resposta|Dica|nível`. Linhas com `#` são comentários.

Quem joga é um grupo de software (QA, dev, design, gestão), adulto, de nível médio-alto a alto,
acostumado às cruzadas diretas de revista. A dica aparece dentro de uma casa pequena da grade.

## Resposta
- De 2 a 14 letras depois de tirar acentos, espaços e hifens. Escreva com a grafia correta (`Açaí`).
- Uma palavra só, sempre que der. Expressões e nomes compostos só quando são muito conhecidos.
- Sem repetição dentro do arquivo, salvo as de até 5 letras, que podem ter várias dicas (veja abaixo). Nada de plural ou conjugação só para fazer volume.
- A grade é um retângulo cheio, com muitos cruzamentos. Por isso, **ao menos metade das entradas
  deve ter de 3 a 6 letras**, com letras comuns (A, E, O, I, R, S, T, N, L, M). O resto, de 7 a 11.

## Dica
- De 6 a 46 caracteres, sem ponto final. O ideal é de 15 a 38.
- Oblíqua, mas justa: trocadilho, duplo sentido, referência, definição lateral. Depois de resolver,
  a pessoa tem que pensar "claro!". Nada de definição de dicionário para palavra óbvia.
- Correta. Na dúvida sobre um fato (data, autor, capital, símbolo), escolha outra dica.
- Concorda com a resposta em gênero, número e classe: verbo pede verbo, sigla avisa `(sigla)`,
  inglês avisa `em inglês` quando não for termo corrente do ofício.
- Quando a dica é uma frase com a resposta faltando, marque o lugar com `(?)`, como nas revistas: `O (?) de Aquiles era
  fatal`, `O (?) negro derruba a certeza`. Nunca deixe o artigo solto ("O de Aquiles…"): ele parece letra ou símbolo.
- Com a resposta na mão, a dica precisa ficar clara. Se ainda pede explicação, escreva outra.
- Não contém a resposta, nem o mesmo radical.
- Sem ofensa a grupos, sem baixaria, sem política partidária atual.
- Varie a forma: não comece várias seguidas do mesmo jeito.

## Várias dicas para a mesma resposta
As curtas voltam sempre, porque toda grade depende delas. Entre dicas do mesmo nível, o sorteio prefere a que está
há mais tempo sem sair, então cada uma deve partir de outro sentido ou referência; trocar palavras de lugar não vale.
As que não são de um tema ficam em `curtas.txt`. Meta: seis dicas para as de 2 letras, cinco para as de 3 e três para
as de 4 mais usadas.

As de 2 letras são as que mais voltam: a grade usa umas quatro, e o banco tem menos de duzentas. Resposta nova de
2 letras vale mais que dica nova para uma que já existe. Ela precisa de ao menos uma dica de nível 1 ou 2, ou fica
fora da partida leve.

## Nível
A nota é do par resposta e dica, para quem resolve revista e não é especialista no tema. Sem nível, vale 2.
- **1, leve:** resposta de uso comum e dica que leva direto a ela. `Forno|Sai pão, entra pizza|1`
- **2, médio:** resposta conhecida com dica oblíqua, ou menos comum com dica generosa. `Chuí|Arroio do extremo sul|2`
- **3, difícil:** termo de especialista, ou dica que pede referência específica. `Kyoto|Cidade da escola de Nishida|3`

A partida leve não usa palavra de nível 3. Por isso todo tema precisa de boa parte das curtas nos níveis 1 e 2.

## Conferir
`pnpm --filter @ladrilho/nest-server words <tema>` mostra o arquivo e a linha de cada caso. Com um tema, ele ainda compara com o
banco inteiro; sem tema, confere tudo.

- **Problema (`!`), que reprova:** repetição, tamanho, dica que entrega a resposta e a mesma dica para duas respostas do
  mesmo tamanho, ainda que em temas diferentes.
- **Aviso (`?`), que você decide:** o mesmo par com níveis diferentes, e a resposta de 4 letras ou mais dentro de outra
  palavra da dica. `Coxa` em "sobrecoxa" entrega; `Riga` em "não é briga" é a graça.

Sem aviso não quer dizer dica boa: fato errado e outra resposta possível só aparecem na leitura. O que quem joga achou ruim
aparece em `pnpm votes`, com o `pnpm dev` rodando, e é por ali que se começa a reescrever.

No PR, `words:new` reprova a dica nova igual a outra da mesma resposta, ou com duas palavras cheias em comum com ela, em
qualquer tema: quase sempre é a mesma ideia. As que já estavam no banco não contam, nem se você retocar uma ou mudá-la de tema.

## Lote novo
**Os três filtros são o mínimo, e não a meta.** Eles tiram a dica errada, ambígua ou repetida. Se ela é tão boa quanto as
melhores que já temos, só a releitura diz. Crescer não vale perder qualidade: na dúvida, o lote fica menor.

**A dica precisa lembrar o tema em que está.** Quem escolheu Qualidade e recebe "Estoura sempre no feriado" (Cano) não sente que
jogou o tema. Esconda o tema e pergunte em qual dos 18 a resposta e a dica cairiam. Se não for o seu, ela vai para o tema certo
ou para `curtas.txt`. Por isso não há cota por tema: cada um recebe só o que rende.

Um lote passa por três filtros e pela releitura antes de entrar, e **quem sai não volta reescrito**: escreva com sobra, duas vezes e meia
o que você quer. O roteiro completo, com o que dizer a cada leitor, está na skill
[lote-de-palavras](../../../.claude/skills/lote-de-palavras/SKILL.md).

1. **Regras.** O conferidor, com os avisos valendo como erro, e nenhuma palavra cheia em comum com outra dica da resposta.
2. **Prova às cegas.** Quem não viu a resposta recebe a dica, o tamanho e, fora da leve, metade das letras. Tem de chegar à
   resposta, e só a ela.
3. **Critérios.** Outro leitor responde às cinco perguntas. Só passa quem tem "sim" em todas; dúvida reprova.
4. **Releitura.** Quem cuida do lote relê as que sobraram ao lado das que o tema já tem e corta as que ficam abaixo delas,
   com o motivo.

### As cinco perguntas
1. **Fato:** tudo o que a dica afirma está certo?
2. **Resposta única:** com o tamanho da palavra, a dica leva a esta resposta, e não a outras igualmente boas?
3. **Nível:** o número está justo para quem não é do tema? Termo que só o especialista conhece nunca é 1.
4. **Interesse:** há uma cena, um duplo sentido, uma lembrança, um ângulo próprio? Definição de dicionário não serve, nem a
   ideia de outra dica dita com outras palavras.
5. **Respeito:** está livre de ofensa e de estereótipo de grupo, povo, idade, gênero ou corpo?

**A segunda dica disputa com a primeira.** A mesa vê antes a que ainda não saiu, e uma dica nova mais fraca toma o lugar da
boa por uma rodada. Se ela só ficar aceitável ao lado da que já existe, não entra.

O primeiro filtro dá sempre o mesmo resultado. O resto depende de leitura: reduz o erro, mas não o elimina.

### A régua da releitura
Pergunte de cada uma: **se ela saísse na grade ao lado destas, alguém notaria a queda?** São do próprio banco:

| Entrada | O que ela faz |
| --- | --- |
| `Selo\|Passaporte da carta\|1` | define de lado, numa imagem só |
| `Coruja\|Dorme no canto alto do gol\|1` | leva a outro sentido, e a resposta continua fácil |
| `Siri\|Crustáceo que atende no iPhone\|1` | junta dois mundos numa cena |
| `E-mail\|O que aquela reunião poderia ter sido\|1` | lembra algo que a mesa já viveu |
| `Demócrito\|Chegou ao átomo sem microscópio\|2` | conta um fato com surpresa |

Estas passaram perto e ficaram de fora, com o motivo:

| Entrada | Por que sai |
| --- | --- |
| `Quase\|Faltou só um pouquinho\|1` | é definição |
| `Igual\|Cada um é, perante a lei\|1` | frase feita, sem ângulo novo |
| `Ira\|Sêneca escreveu um tratado contra ela\|2` | informa, e mais nada |

