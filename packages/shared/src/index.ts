/** Contrato entre cliente e servidor. A solução da grade nunca sai do servidor. */

export type Dir = 'A' | 'D'; // A = horizontal, D = vertical
export type VoiceState = 'off' | 'on' | 'muted';
export type PageKind = 'inteira' | 'dividida';
export type Phase = 'lobby' | 'playing' | 'finished';

/**
 * Versão da conversa entre o cliente e o servidor. Suba quando uma aba que já estava aberta fosse entender errado o que o
 * servidor novo envia: ele a recusa, e a pessoa é avisada para recarregar a página. Até a 0.5.0, a aba não a informa.
 */
export const PROTOCOL = 2;

export const MAX_PLAYERS = 12;
export const NAME_MAX = 16;
export const CHAT_MAX = 240;

/** Esmaltes dos jogadores. O índice é o que trafega na rede. */
export const GLAZES = [
  { name: 'Caqui', hex: '#cf4f26' },
  { name: 'Petróleo', hex: '#147a80' },
  { name: 'Mostarda', hex: '#b57a08' },
  { name: 'Ameixa', hex: '#8b3a6e' },
  { name: 'Musgo', hex: '#557a2e' },
  { name: 'Anil', hex: '#3a5bc7' },
  { name: 'Rosa', hex: '#cc4f85' },
  { name: 'Ardósia', hex: '#56636f' },
  { name: 'Céu', hex: '#2b95d6' },
  { name: 'Uva', hex: '#5b2fa8' },
  { name: 'Cereja', hex: '#a3122f' },
  { name: 'Carvão', hex: '#2a2d36' },
] as const;

/** Os bichos que cada pessoa pode ser. O índice trafega na rede e dá nome à figura em `avatars/`: só acrescente ao fim. */
export const ANIMALS = [
  'Raposa',
  'Preguiça',
  'Coruja',
  'Polvo',
  'Pinguim',
  'Panda',
  'Ouriço',
  'Lontra',
  'Guaxinim',
  'Lhama',
  'Coala',
  'Sapo',
  'Flamingo',
  'Tubarão',
  'Leão',
  'Tigre',
  'Lobo',
  'Urso',
  'Urso-polar',
  'Gato',
  'Gato preto',
  'Cachorro',
  'Macaco',
  'Gorila',
  'Orangotango',
  'Mico',
  'Cavalo',
  'Zebra',
  'Burro',
  'Alce',
  'Cervo',
  'Bisão',
  'Vaca',
  'Búfalo',
  'Porco',
  'Javali',
  'Carneiro',
  'Cabra',
  'Dromedário',
  'Girafa',
  'Elefante',
  'Mamute',
  'Rinoceronte',
  'Hipopótamo',
  'Leopardo',
  'Camundongo',
  'Rato',
  'Hamster',
  'Coelho',
  'Esquilo',
  'Castor',
  'Morcego',
  'Gambá',
  'Canguru',
  'Texugo',
  'Peru',
  'Galinha',
  'Galo',
  'Pintinho',
  'Passarinho',
  'Pomba',
  'Águia',
  'Pato',
  'Cisne',
  'Dodô',
  'Pavão',
  'Papagaio',
  'Ganso',
  'Corvo',
  'Jacaré',
  'Tartaruga',
  'Lagarto',
  'Cobra',
  'Dragão',
  'Braquiossauro',
  'Tiranossauro',
  'Baleia',
  'Golfinho',
  'Foca',
  'Peixe',
  'Peixe-palhaço',
  'Baiacu',
  'Água-viva',
  'Caranguejo',
  'Lagosta',
  'Camarão',
  'Lula',
  'Caracol',
  'Borboleta',
  'Lagarta',
  'Formiga',
  'Abelha',
  'Besouro',
  'Joaninha',
  'Grilo',
  'Aranha',
  'Escorpião',
  'Mosquito',
  'Unicórnio',
  'Caramelo',
] as const;

/** Uma rodada tem de 1 a PAGES_MAX páginas; cada página traz uma grade em pé ou duas deitadas. */
export const PAGES_MAX = 4;
export const PAGES: Record<
  PageKind,
  { label: string; blurb: string; grids: number; w: number; h: number; hints: number }
> = {
  inteira: { label: 'Inteira', blurb: 'uma grade em pé', grids: 1, w: 11, h: 15, hints: 3 },
  dividida: { label: 'Dividida', blurb: 'duas grades deitadas', grids: 2, w: 11, h: 7, hints: 2 },
};
/** A rodada de costume: uma página inteira e uma dividida. */
export const PAGES_DEFAULT: PageKind[] = ['inteira', 'dividida'];

/** Dificuldade da rodada: muda as palavras e as dicas sorteadas, não as regras. */
export const LEVELS = [
  { id: 1, name: 'Leve', blurb: 'Palavras conhecidas e dicas que vão direto ao ponto' },
  { id: 2, name: 'Médio', blurb: 'De tudo um pouco, com dicas de duplo sentido' },
  { id: 3, name: 'Difícil', blurb: 'Referências raras e dicas que dão voltas' },
] as const;
export type Level = (typeof LEVELS)[number]['id'];
export const LEVEL_DEFAULT: Level = 2;

/** Famílias em que a sala e o ranking agrupam os temas. */
export const THEME_GROUPS = [
  { id: 'saberes', name: 'Saberes' },
  { id: 'artes', name: 'Artes e letras' },
  { id: 'mundo', name: 'Mundo e gente' },
  { id: 'oficio', name: 'Do ofício' },
] as const;

export const THEMES = [
  { id: 'mistura', name: 'Mistura', group: null, blurb: 'De tudo, com uma pitada do ofício' },
  { id: 'filosofia', name: 'Filosofia', group: 'saberes', blurb: 'De Tales aos existencialistas' },
  { id: 'ciencia', name: 'Ciência', group: 'saberes', blurb: 'Do quark ao quasar' },
  {
    id: 'historiabr',
    name: 'História do Brasil',
    group: 'saberes',
    blurb: 'Capitanias, revoltas e repúblicas',
  },
  {
    id: 'historia',
    name: 'História Geral',
    group: 'saberes',
    blurb: 'Impérios, batalhas e tratados',
  },
  { id: 'geografia', name: 'Geografia', group: 'saberes', blurb: 'Rios, capitais e relevos' },
  { id: 'natureza', name: 'Natureza', group: 'saberes', blurb: 'Bichos raros e rochas' },
  { id: 'arte', name: 'Artes', group: 'artes', blurb: 'Telas, palcos e fachadas' },
  { id: 'musica', name: 'Música', group: 'artes', blurb: 'Da partitura ao vinil' },
  { id: 'literatura', name: 'Literatura', group: 'artes', blurb: 'Autores, tramas e personagens' },
  { id: 'cinema', name: 'Cinema', group: 'artes', blurb: 'Cenas, sets e diretores' },
  { id: 'palavras', name: 'Léxico', group: 'artes', blurb: 'Palavras, sentidos e expressões' },
  { id: 'brasil', name: 'Brasil', group: 'mundo', blurb: 'Festas, falas e costumes' },
  { id: 'cozinha', name: 'Cozinha', group: 'mundo', blurb: 'Técnicas e ingredientes' },
  { id: 'esportes', name: 'Esportes', group: 'mundo', blurb: 'Da várzea ao tatame' },
  { id: 'dev', name: 'Código', group: 'oficio', blurb: 'De ponteiros a gambiarras' },
  { id: 'qa', name: 'Qualidade', group: 'oficio', blurb: 'Testes, bugs e paradoxos' },
  { id: 'design', name: 'Design', group: 'oficio', blurb: 'Tipos, telas e escolas' },
  { id: 'gestao', name: 'Projetos', group: 'oficio', blurb: 'Leis, ritos e prazos' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];

/** Temas da rodada em ordem fixa e sem repetição; vazio ou com Mistura, vale só a Mistura. */
export function tidyThemes(ids: readonly unknown[]): ThemeId[] {
  const out = THEMES.filter((t) => ids.includes(t.id)).map((t) => t.id);
  return !out.length || out.includes('mistura') ? ['mistura'] : out;
}

export type GroupId = (typeof THEME_GROUPS)[number]['id'];

export const hasGroup = (ids: readonly ThemeId[], group: GroupId): boolean =>
  THEMES.every((t) => t.group !== group || ids.includes(t.id));

/** Marca a categoria inteira, sem mexer nos outros temas. Se ela já está toda marcada, desmarca. */
export function toggleGroup(ids: readonly ThemeId[], group: GroupId): ThemeId[] {
  const own = THEMES.filter((t) => t.group === group).map((t) => t.id);
  const rest = ids.filter((id) => id !== 'mistura' && !own.includes(id));
  return tidyThemes(hasGroup(ids, group) ? rest : [...rest, ...own]);
}

/** A categoria inteira aparece com o nome dela, e não tema por tema. */
export function themeLabel(ids: readonly ThemeId[]): string {
  const name = (id: ThemeId) => {
    const theme = THEMES.find((t) => t.id === id);
    const group = THEME_GROUPS.find((g) => g.id === theme?.group);
    return group && hasGroup(ids, group.id) ? group.name : (theme?.name ?? id);
  };
  const names = [...new Set(ids.map(name))];
  if (names.length > 2) return `${names[0]} e mais ${names.length - 1}`;
  return names.join(names.some((n) => n.includes(' e ')) ? ', ' : ' e ');
}

export interface Scenery {
  id: string;
  name: string;
  /** Temas que levam a ele no automático. */
  themes: readonly ThemeId[];
}
/** Cenários da mesa. O primeiro é o padrão: fica com os temas que nenhum outro pediu e com os empates. */
export const SCENERIES = [
  { id: 'madeira', name: 'Madeira', themes: [] },
  { id: 'praia', name: 'Praia', themes: ['geografia', 'natureza'] },
  { id: 'boteco', name: 'Boteco', themes: ['brasil', 'cozinha', 'esportes'] },
  { id: 'revista', name: 'Revista', themes: ['palavras'] },
  {
    id: 'biblioteca',
    name: 'Biblioteca',
    themes: ['filosofia', 'historiabr', 'historia', 'literatura'],
  },
  { id: 'atelie', name: 'Ateliê', themes: ['arte', 'design', 'gestao'] },
  { id: 'laboratorio', name: 'Laboratório', themes: ['ciencia', 'dev', 'qa'] },
  { id: 'palco', name: 'Palco', themes: ['musica', 'cinema'] },
] as const satisfies readonly Scenery[];
export type SceneryId = (typeof SCENERIES)[number]['id'];
/** A escolha da mesa: um cenário ou deixar que os temas decidam. */
export type SceneryPick = SceneryId | 'auto';

/** No automático vale o sorteio da mesa, entre os cenários que mais combinam com os temas. */
export function sceneryOf(pick: SceneryPick, themes: readonly ThemeId[], draw: number): SceneryId {
  if (pick !== 'auto') return pick;
  const fit = fitting(SCENERIES, themes);
  return fit[draw % fit.length].id;
}

/** Os cenários com mais temas marcados. Se nenhum tema tem cenário, como na Mistura, servem todos. */
export function fitting<T extends Scenery>(list: readonly T[], themes: readonly ThemeId[]): T[] {
  const votes = list.map((s) => themes.filter((t) => s.themes.includes(t)).length);
  const most = Math.max(...votes);
  return list.filter((_, i) => votes[i] === most);
}

export interface WordView {
  id: number;
  dir: Dir;
  row: number;
  col: number;
  len: number;
  /** Índice da grade em que está. */
  on: number;
  clue: string;
  /** Preenchidos só depois que a conferência confirma a palavra. */
  answer?: string;
  color?: number;
  /** A mesa desistiu dela e votou para ver a resposta. */
  opened?: boolean;
}

export interface GridView {
  w: number;
  h: number;
  /** Página a que pertence, a partir de 0. */
  page: number;
  /** Número da primeira casa: as casas são contadas em sequência por toda a rodada. */
  at: number;
}

export interface PuzzleView {
  /** Todas as páginas da rodada, inclusive as que ainda vão abrir. */
  pages: PageKind[];
  /** Só as grades e as palavras das páginas já abertas: a próxima vem quando a atual fecha. */
  grids: GridView[];
  themes: ThemeId[];
  words: WordView[];
}

export interface CellView {
  i: number;
  ch: string;
  /** Confirmada ou revelada: não muda mais. */
  locked: boolean;
  /** Esmalte de quem acertou a palavra. */
  color: number | null;
  /** Lápis de quem escreveu a letra. */
  pen: number | null;
  /** Dada pela lâmpada ou aberta pela mesa. */
  hint?: boolean;
}

export interface Player {
  id: string;
  name: string;
  color: number;
  avatar: number;
  score: number;
  words: number;
  assists: number;
  /** Palpites que a conferência derrubou. */
  misses: number;
  online: boolean;
  voice: VoiceState;
  cursor: { cell: number; dir: Dir } | null;
}

export interface GameView {
  puzzle: PuzzleView;
  cells: CellView[];
  elapsed: number;
  hints: number;
  /** Palavras que a última conferência derrubou e ninguém mexeu ainda. */
  wrong: number[];
  vote: Vote | null;
}

/** Pedido de conferência em aberto. */
export interface Vote {
  ids: string[];
  need: number;
  /** A grade encheu: a conferência acontece sozinha se ninguém mudar nada. */
  full: boolean;
  /** O voto é para ver a resposta desta palavra, e não para conferir. */
  word?: number;
  /** Tempo restante. */
  ms: number;
}

/** Resultado de uma palavra na conferência. */
export interface Verdict {
  word: number;
  ok: boolean;
  /** O que estava escrito, ou a grafia com acentos quando acertaram. */
  text: string;
  /** Quem escreveu a maior parte do palpite. */
  by: string | null;
  name: string;
  color: number;
  gains: { id: string; points: number }[];
  /** A mesa votou para ver a resposta: ninguém acertou. */
  opened?: boolean;
}

/** O que se acha de uma dica. `ruim` é sem dizer o motivo; os outros três são motivos. */
export const RATINGS = ['boa', 'ruim', 'confusa', 'errada', 'tema'] as const;
export type Rating = (typeof RATINGS)[number];

export interface ChatMsg {
  id: number;
  kind: 'chat' | 'help' | 'event';
  from: string | null;
  name: string;
  color: number;
  text: string;
  word?: number;
}

export interface RoomView {
  code: string;
  host: string;
  phase: Phase;
  themes: ThemeId[];
  pages: PageKind[];
  level: Level;
  scenery: SceneryPick;
  /** Número sorteado pelo servidor: no automático, decide o cenário da mesa. */
  draw: number;
  /** Se a partida dá letras reveladas. */
  allowHints: boolean;
  /** A mesa pode votar para ver a resposta de uma palavra em que travou. */
  allowOpen: boolean;
  players: Player[];
  chat: ChatMsg[];
  game: GameView | null;
}

/** O que o convite mostra antes de a pessoa entrar. */
export interface Invitation {
  host: string;
  phase: Phase;
  full: boolean;
  /** Quem está na mesa agora. */
  players: Pick<Player, 'name' | 'color' | 'avatar'>[];
}

export type ClientMsg =
  /** `person` é o código aleatório do navegador: diz quais palavras ele já viu, e nunca chega aos outros. */
  | {
      t: 'join';
      /** `PROTOCOL` da aba. */
      v: number;
      code?: string;
      name: string;
      color: number;
      avatar: number;
      token?: string;
      person?: string;
    }
  | { t: 'leave' }
  /** Trocar de bicho ou de cor, fora da partida. */
  | { t: 'look'; color: number; avatar: number }
  /** Sem `scenery`, `allowHints` ou `allowOpen`, eles ficam como estão. */
  | {
      t: 'options';
      themes: ThemeId[];
      pages: PageKind[];
      level: Level;
      scenery?: SceneryPick;
      allowHints?: boolean;
      allowOpen?: boolean;
    }
  | { t: 'start' }
  | { t: 'lobby' }
  | { t: 'cursor'; cell: number; dir: Dir }
  | { t: 'set'; cell: number; ch: string }
  | { t: 'hint'; cell: number }
  | { t: 'help'; word: number }
  | { t: 'check' }
  /** Pede, ou apoia, ver a resposta de uma palavra em que a mesa travou. */
  | { t: 'open'; word: number }
  /** Opinião sobre a dica de uma palavra já resolvida. Não vai para os outros; votar de novo troca o voto. */
  | { t: 'rate'; word: number; rating: Rating }
  | { t: 'chat'; text: string }
  | { t: 'voice'; state: VoiceState }
  | { t: 'signal'; to: string; data: unknown };

export type ServerMsg =
  | { t: 'welcome'; you: string; token: string; room: RoomView; ice: RTCIceServer[] }
  | { t: 'error'; code: 'not-found' | 'full' | 'deal' | 'outdated'; text: string }
  | { t: 'player'; player: Player }
  | { t: 'left'; id: string }
  | { t: 'host'; id: string }
  | {
      t: 'options';
      themes: ThemeId[];
      pages: PageKind[];
      level: Level;
      scenery: SceneryPick;
      draw: number;
      allowHints: boolean;
      allowOpen: boolean;
    }
  | { t: 'dealing'; on: boolean }
  | { t: 'game'; game: GameView }
  /** A página atual fechou: a mesma partida, com a próxima página aberta. */
  | { t: 'page'; game: GameView }
  | { t: 'lobby' }
  | { t: 'cursor'; id: string; cell: number; dir: Dir }
  | { t: 'cell'; cell: number; ch: string; by: string }
  | { t: 'hint'; cell: number; ch: string; by: string; hints: number }
  | { t: 'vote'; vote: Vote | null }
  | { t: 'verdict'; items: Verdict[] }
  | { t: 'finished'; elapsed: number }
  | { t: 'help'; word: number; by: string }
  | { t: 'chat'; msg: ChatMsg }
  | { t: 'signal'; from: string; data: unknown };

/** Linha do ranking: o acumulado de uma pessoa, reconhecida pelo nome. */
export interface RankRow {
  name: string;
  color: number;
  avatar: number;
  matches: number;
  wins: number;
  points: number;
  words: number;
  misses: number;
}

type Spot = Pick<WordView, 'row' | 'col' | 'dir' | 'on'>;
type Grids = readonly Pick<GridView, 'w' | 'h' | 'at'>[];

/** Caminho da seta entre a dica e a primeira letra: reta, dobrando a esquina na borda ou voltando. */
export type ClueTurn = 'straight' | 'bent' | 'back';
export interface ClueSpot {
  cell: number;
  turn: ClueTurn;
  /** Cada casa de dica anuncia até duas palavras: uma por esta saída, outra pela de baixo. */
  exit: 'right' | 'down';
}

/**
 * Onde fica a dica de uma palavra: na casa antes da primeira letra ou, na borda, dobrando a esquina, de cima para a horizontal e
 * da esquerda para a vertical. Quando essa casa não existe ou já é letra, a dica fica do outro lado, com a seta que volta:
 * embaixo da horizontal e à direita da vertical. `words` são as palavras da rodada.
 */
export function clueSpot(
  w: Spot,
  words: readonly (Spot & Pick<WordView, 'len'>)[],
  grids: Grids,
): ClueSpot {
  const g = grids[w.on];
  const start = g.at + w.row * g.w + w.col;
  const across = w.dir === 'A';
  if (goesBack(w, words))
    return {
      cell: across ? start + g.w : start + 1,
      turn: 'back',
      exit: across ? 'right' : 'down',
    };
  const bent = (across ? w.col : w.row) === 0;
  const above = bent === across;
  return {
    cell: above ? start - g.w : start - 1,
    turn: bent ? 'bent' : 'straight',
    exit: above ? 'down' : 'right',
  };
}

/** A palavra nasce no canto, desce pela primeira coluna ou sai da última letra de outra que segue pela borda. */
function goesBack(w: Spot, words: readonly (Spot & Pick<WordView, 'len'>)[]): boolean {
  if (w.col === 0 && (w.dir === 'D' || w.row === 0)) return true;
  if (w.dir === 'D' && w.row > 0) return false;
  if (w.dir === 'A' && w.col > 0) return false;
  return words.some((o) => {
    if (o.on !== w.on || o.dir === w.dir) return false;
    return o.dir === 'A'
      ? o.row === 0 && o.col + o.len - 1 === w.col
      : o.col === 0 && o.row + o.len - 1 === w.row;
  });
}

/** Tira acentos e cedilha: na grade, "AÇAÍ" vira "ACAI". */
export function plain(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function wordCells(w: Spot & Pick<WordView, 'len'>, grids: Grids): number[] {
  const g = grids[w.on];
  const start = g.at + w.row * g.w + w.col;
  return Array.from({ length: w.len }, (_, k) => start + k * (w.dir === 'A' ? 1 : g.w));
}

/** Em que grade está uma casa. */
export function gridOf(cell: number, grids: Grids): number {
  return grids.findIndex((g) => cell >= g.at && cell < g.at + g.w * g.h);
}
