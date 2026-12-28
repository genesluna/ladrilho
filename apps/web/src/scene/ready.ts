/** Fontes com que as texturas da cena são desenhadas. */
const FONTS = [
  '64px "Young Serif"',
  '64px "Patrick Hand"',
  '600 40px "Barlow Condensed"',
  '700 64px "Figtree Variable"',
];
/** Rede ruim não pode deixar a mesa sem aparecer: passado o prazo, ela sai com a letra que houver. */
const FONTS_LIMIT = 3000;
/** Aba em segundo plano não desenha quadros: sem um prazo, a cena só chegaria quando a pessoa voltasse. */
const PAINT_LIMIT = 500;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** As letras dos azulejos ficam gravadas na textura: esperar as fontes evita letras trocadas. */
const lettered = () =>
  Promise.race([
    Promise.allSettled(FONTS.map((font) => document.fonts.load(font))),
    wait(FONTS_LIMIT),
  ]);

/** O quadro já foi para a tela: o `setTimeout` corre depois da pintura, e o `requestAnimationFrame`, antes. */
const painted = () =>
  Promise.race([
    new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done))),
    wait(PAINT_LIMIT),
  ]);

/** Hora de montar a cena. Montá-la prende o navegador: a interface precisa já estar na tela. */
export const sceneTurn = () => Promise.all([lettered(), painted()]);
