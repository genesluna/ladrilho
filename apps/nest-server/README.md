# O servidor antigo, em NestJS

**Depreciado.** O jogo usa o [`apps/server-rust`](../server-rust): é ele que vai para a produção e que o `pnpm dev` sobe. Regra,
mensagem, consulta ou migração nova entra lá, e não aqui.

A pasta continua porque parte dela segue em uso:

| Pasta | Situação |
| --- | --- |
| `words/*.txt` e `words/GUIA.md` | **Em uso.** É o banco de palavras do jogo |
| `src/words/` (`words`, `words:new`, `batch`, `levels`, `repeat`) | **Em uso.** As ferramentas de quem escreve dicas |
| `src/words/words.service.ts`, `src/db/` | Só para o `levels` e o `repeat`, que medem o sorteio daqui |
| `src/main.ts`, `src/game/` | Depreciado. Serve de comparação para o servidor em Rust, em [`parity/`](../server-rust/parity) |

- **O gerador daqui (`packages/engine`) parou no tempo:** só o do Rust evolui, e o `levels` e o `repeat` ainda medem este.
- **Mudou um peso do sorteio em Rust?** Mude aqui também: os testes do Rust acusam o número que ficou para trás.
- **Para subir este servidor**, numa comparação: `PORT=3101 pnpm --filter @ladrilho/nest-server dev`. Sem `DATABASE_URL`, ele usa um
  Postgres embutido em `.data`.
