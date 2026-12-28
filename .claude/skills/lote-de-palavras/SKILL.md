---
name: lote-de-palavras
description: Escreve palavras e dicas novas para um tema do Ladrilho e as passa pelos três filtros de qualidade (regras, prova às cegas e critérios) e por uma releitura contra as melhores do banco, sem pedir revisão a ninguém. Use quando pedirem lote novo, mais palavras, mais dicas, curtas de um tema ou reforço do banco. Não serve para corrigir uma ou duas dicas.
---

# Lote de palavras

Leia antes [GUIA.md](../../../apps/nest-server/words/GUIA.md): lá estão o padrão da resposta, da dica e do nível, e as cinco
perguntas. Aqui está só a ordem do trabalho.

**Os filtros são o mínimo, e não a meta.** O acervo cresce sem perder o nível que já tem. Lote pequeno e bom vale mais que lote
cheio. Se o tema não render o que pediram, entregue menos.

**Uma passada só.** Dica reprovada sai do lote; não a conserte nem repita a leitura para salvá-la. Nos dois
primeiros testes ficou menos da metade: escreva duas vezes e meia o que foi pedido.

## 1. Escolher o que falta

Rode `pnpm --filter @ladrilho/nest-server words <tema>`. Sem outro pedido, prefira nesta ordem:

1. respostas de 3 a 6 letras de nível 1 e 2 que o tema ainda não tem (o comando só conta; confira no arquivo do tema);
2. outra dica, com outro sentido, para respostas de até 5 letras que o tema já tem.

Antes de escrever a dica de uma resposta, procure-a no banco inteiro e parta de um ângulo que nenhum tema usou:

```sh
grep -inE "^v.{1,2}nus\|" apps/nest-server/words/*.txt
```

Maiúscula e acento variam de um arquivo para outro, e `.{1,2}` no lugar da letra acentuada acha as duas formas.

## 2. Escrever

Grave `Resposta|Dica|nível`, uma por linha, em `.data/lotes/<tema>-<n>/candidatas.txt`, numa pasta nova. O git ignora `.data`.

## 3. Filtrar

O comando é o mesmo todas as vezes. Ele olha o que há na pasta, escreve o arquivo seguinte e diz o que falta:

```sh
pnpm --filter @ladrilho/nest-server batch <tema> .data/lotes/<tema>-<n>
```

| Vez | Ele escreve | Falta |
| --- | --- | --- |
| 1ª | `prova.txt` | `respostas.txt`, do leitor às cegas |
| 2ª | `leitura.txt` | `votos.txt`, do leitor crítico |
| 3ª | `finalistas.txt` | `cortes.txt`, da sua releitura |
| 4ª | `aprovadas.txt` e `resumo.md` | o [teste de tema](#teste-de-tema) |

Os dois leitores são subagentes novos, sem o contexto desta conversa: quem escreveu a dica não consegue lê-la como quem não
sabe a resposta. Não lhes diga quem escreveu, quantas devem passar nem o que você achou.

Se o comando avisar que o arquivo é de outra versão, o lote ou o banco mudou no meio. Comece outra pasta.

### Leitor às cegas

Copie `prova.txt` para uma pasta temporária vazia, fora do projeto, porque ao lado dela estão as respostas. Peça:

> Você é um jogador de cruzadas diretas brasileiras fazendo uma prova às cegas. Leia só `<cópia de prova.txt>`. Não abra nem
> pesquise outro arquivo e não use a web: ver as respostas invalida a prova. Resolva de cabeça, sem scripts.
>
> Cada linha é `número|dica|quantas letras|letras já cruzadas`, sem acento, com `_` nas casas vazias. `(?)` marca o lugar da
> resposta. O tema da mesa é `<nome do tema>`.
>
> Dê primeiro a resposta que você escreveria na grade. Se outra palavra do mesmo tamanho, que respeite as letras, servir tão bem
> quanto ela para um jogador comum, ponha-a depois de uma vírgula. Não force alternativas. Se nada vier, deixe vazio.
>
> Escreva em `<pasta temporária>/respostas.txt` uma linha por item, `número|resposta` ou `número|resposta, alternativa`. No
> fim, diga quantas linhas escreveu e se abriu algum outro arquivo.

O nome é o que aparece no jogo (`THEMES`, em `packages/shared/src/index.ts`): `dev` é Código. Para `curtas`, diga Mistura.

Copie as respostas para a pasta do lote sem mudar nada. Se ele abriu outro arquivo, descarte-as e chame outro leitor.

### Leitor crítico

> Você é o leitor crítico de um lote de dicas para cruzadas diretas brasileiras, que você não escreveu. Leia "Dica", "Nível" e
> "As cinco perguntas" em `apps/nest-server/words/GUIA.md`, e depois `<pasta do lote>/leitura.txt`. Não abra outros arquivos da pasta
> do lote e não use scripts: leia uma a uma.
>
> Cada item é `número|resposta|dica|nível`, seguido das dicas que a resposta já tem no banco. Responda às cinco perguntas, na
> ordem do guia, com `sim`, `não` ou `dúvida`. Seja exigente, mas não invente defeito: o que não é `sim` elimina a dica.
>
> Escreva em `<pasta do lote>/votos.txt` uma linha por item, `número|voto1, voto2, voto3, voto4, voto5`. No fim, dê em uma linha o
> motivo de cada voto que não foi `sim`.

### Releitura

Esta é sua, e não de um subagente. Leia `finalistas.txt` ao lado de umas quarenta dicas que o tema já tem e da
[régua do guia](../../../apps/nest-server/words/GUIA.md#a-régua-da-releitura). Corte o que ficaria abaixo delas na mesma grade, o fato em
que você não poria a mão no fogo, a que repete a cena de outra do lote e a segunda dica mais fraca que a primeira. Grave
`número|motivo`, um por linha, em `cortes.txt`. Se nada cair, grave o arquivo vazio e diga isso no PR.

### Teste de tema

Antes de incluir, dê a um leitor novo só `número|resposta|dica` das aprovadas, embaralhadas com dicas de outros temas e sem dizer de
que tema é o lote. Peça:

> Diga que tema de jogo cada dupla lembra: até dois, o mais forte primeiro, ou `nenhum`. Não force: `nenhum` é uma resposta tão boa
> quanto as outras. Os temas são `<os 18, com a descrição de cada um>`.

A que não cair no tema do lote passa por um segundo leitor. Se os dois disserem outro tema, ela vai para ele. Se não concordarem ou
disserem `nenhum`, vai para `curtas.txt`. Confira a escolha deles: comida de verdade é Cozinha, mesmo sem técnica.

## 4. Incluir

```sh
cat .data/lotes/<tema>-<n>/aprovadas.txt >> apps/nest-server/words/<tema>.txt
pnpm --filter @ladrilho/nest-server words <tema>
pnpm --filter @ladrilho/nest-server words:new
pnpm --filter @ladrilho/nest-server test bank
```

Muitas curtas? Compare também o `repeat` de antes e depois, como manda o [AGENTS.md](../../../AGENTS.md#comandos).

Na descrição do PR, ponha quantas dicas você escreveu, quantas saíram em cada filtro e cinco exemplos de aprovadas.

## Sinais de que algo deu errado

- **Passou mais de nove em cada dez** candidatas pelos critérios: o leitor foi complacente. Diga isso no PR, sem rodar de novo.
- **Ficou menos de um terço** do lote no fim: o problema é a escrita. Leia `resumo.md` e escreva um lote novo, sem as respostas que caíram.
- **A prova às cegas falhou em massa:** confira se o leitor respeitou os números das linhas.
