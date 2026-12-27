/**
 * `pnpm --filter @ladrilho/server votes`: as dicas que travaram uma mesa ou receberam voto ruim, das piores para as
 * melhores. Lê o banco de `DATABASE_URL` ou, sem ela, o de desenvolvimento, com o `pnpm dev` parado.
 */
import { connect } from '../db/db.ts';
import { WordsService } from './words.service.ts';

const NAMES = {
  ruim: 'ruim',
  confusa: 'confusa',
  errada: 'errada',
  tema: 'fora do tema',
  boa: 'boa',
} as const;

const list = await new WordsService(await connect()).toReview();
console.log(list.length ? `Dicas para rever: ${list.length}\n` : 'Nenhuma dica para rever.');
for (const { themes, answer, clue, opened, votes } of list) {
  const why = Object.entries(NAMES).flatMap(([id, name]) =>
    votes[id as keyof typeof NAMES] ? `${name} ${votes[id as keyof typeof NAMES]}` : [],
  );
  if (opened) why.unshift(`aberta ${opened}`);
  console.log(`${themes.join(', ')}: ${answer} | ${clue}\n    ${why.join(', ')}`);
}
process.exit(0);
