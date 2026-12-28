# O servidor antigo, em NestJS

**Depreciado.** O jogo usa o [`apps/server-rust`](../server-rust): é ele que vai para a produção e que o `pnpm dev` sobe. Regra,
mensagem, consulta ou migração nova entra lá, e não aqui.

A pasta continua porque parte dela segue em uso:

| Pasta | Situação |
| --- | --- |
| `words/*.txt` e `words/GUIA.md` | **Em uso.** É o banco de palavras do jogo |
| `src/words/` (`words`, `words:new`, `batch`) | **Em uso.** As ferramentas de quem escreve dicas |
| `src/main.ts`, `src/game/`, `src/db/`, `src/words/words.service.ts` | Depreciado. Serve de comparação para o servidor em Rust, em [`parity/`](../server-rust/parity) |

- **O sorteio e o gerador daqui pararam no tempo:** só os do Rust evoluem, e são eles que as [medidas](../server-rust#medir-o-gerador) usam.
- **Para subir este servidor**, numa comparação: `PORT=3101 pnpm --filter @ladrilho/nest-server dev`. Sem `DATABASE_URL`, ele usa um
  Postgres embutido em `.data`.
