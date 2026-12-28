# Quality gate

Portão de qualidade dos PRs para a `dev`, sem serviço externo. O mesmo script (`scripts/qg.sh`) roda na sua máquina, com
`pnpm qg`, e no CI, com a mesma configuração (`quality-gate.properties`, na raiz). Ele mede o que está **commitado** no
branch desde a `origin/dev`, como o PR mostra, e não o resto do repositório.

| Lane | Ferramenta | Reprova quando | Bloqueia o merge? |
| --- | --- | --- | --- |
| Testes | Vitest | uma suíte falha ou não gera o lcov | **sim** |
| Cobertura do patch | `diff-coverage.mjs` | menos de 60% das linhas novas foram executadas | **não**, só avisa |
| Servidor em Rust | rustfmt, clippy, `cargo test`, as dicas novas e, se o PR muda algo dela, a imagem | a formatação, o linter (com o mesmo limite de complexidade) ou um teste falha, uma dica nova repete outra, ou a imagem de produção não sobe | **sim** |
| Code smells e complexidade | `eslint-plugin-sonarjs` | o PR traz um smell novo, ou uma função passa de 15 ou piora | **sim** |
| Duplicação | `jscpd` | um trecho repetido inclui linhas que o PR acrescentou | **sim** |
| Segurança | Semgrep, no Docker | há achado `ERROR` no código alterado | **sim** |

**A cobertura não é meta.** O que protege o jogo é teste bom, não porcentagem. O número só mostra o que ficou sem teste:
escreva um onde ele pegaria um bug de verdade, e deixe o aviso onde não.

**Só conta o que o PR trouxe.** O código anterior ao gate tem smells, e mexer num arquivo não obriga a arrumá-lo inteiro.
O achado é reconhecido pela regra e pelo texto da linha, e a complexidade de uma função pode ficar como está ou cair, não
subir. Um arquivo renomeado conta como novo.

**Uma lane que não mediu reprova.** Pulada, cancelada ou sem resultado não é o mesmo que limpa.

## Na sua máquina

```sh
pnpm qg                 # tudo
pnpm qg:coverage        # testes e cobertura do patch
pnpm qg:smells          # code smells e complexidade
pnpm qg:duplication     # duplicação
pnpm qg:security        # segurança (precisa do Docker)
```

- Do Rust, o `pnpm qg` só mede duplicação e segurança. O resto é `pnpm cargo fmt`, `pnpm cargo clippy --all-targets` e
  `pnpm cargo test`.
- A árvore precisa estar limpa. Para iterar, corrija, `git commit --amend --no-edit` e rode de novo a lane que falhou.
- `QG_TARGET=origin/outro pnpm qg` compara com outra base, e `QG_VERBOSE=1` mostra a saída crua das ferramentas.
- No Windows, rode pelo Git Bash.
- Medir a cobertura deixa os testes mais lentos, e por isso o script `coverage` dá 20 s a cada um.
- Os relatórios ficam em `reports/`, fora do git. Na primeira vez, o linter e as imagens são baixados.

## No CI

O job `testes` roda as suítes uma vez só, já medindo a cobertura, o `rust` confere o servidor em Rust, e o
`gate / quality-gate` roda as outras lanes, junta tudo num comentário do PR e dá o veredito. O PR da `dev` para a `main` não passa por aqui: tudo nele já passou. O título
do PR tem o próprio workflow, `pr-title.yml`, com a regra em `commitlint.config.js`.

Para desligar o bloqueio sem commit, crie a variável de repositório `QUALITY_GATE_ENFORCE` com `false`.

## Ajustes

Limites, pastas e exclusões ficam em `quality-gate.properties`. Fora dele, só a sensibilidade da duplicação
(`.jscpd.json`), as regras do linter (`sonar-lint/rules.mjs`, que o `pnpm lint` também usa) e as versões das ferramentas
(`jscpd.version`, o topo do `scripts/qg.sh` e o `sonar-lint/package.json`). Os `*.test.mjs` testam o próprio
gate: `pnpm test:qg`.
