const STEP = 0.25;
const FLOOR = 0.75;
/** Quadros de cada medição; a da prova é mais curta, porque a mesa fica borrada. */
const WINDOW = 90;
const PROBE = 45;
/** Segundos que uma medição pode durar: contada só em quadros, ela levaria quase um minuto no aparelho mais lento. */
const LIMIT = 3;
/** Segundos sem quadro que tanto podem ser uma pausa, como a da aba em segundo plano, quanto lentidão. */
const PAUSE = 0.25;
/** Pausas seguidas a partir das quais é lentidão. A montagem da mesa também trava algumas vezes, em qualquer aparelho. */
const STALLS = 8;
/** Segundos por quadro a partir dos quais a mesa perde fluidez. */
const SLOW = 1 / 42;
/** Medições boas seguidas antes de tentar mais nitidez. */
const PATIENCE = 10;

/** Ritmo de quem corre a 30 quadros por segundo, com folga para o arredondamento do navegador. */
const halved = (pace: number) => pace > 1 / 36 && pace < 1 / 27;

/**
 * Baixa a resolução quando o aparelho sofre e a devolve quando ele folga.
 *
 * Trinta quadros por segundo tanto podem ser cansaço quanto economia de energia, que limita o ritmo de
 * qualquer página. Só dá para saber provando: se a resolução mínima não acelera nada, a culpa não é dela.
 */
export class Sharpness {
  /** Teto da resolução; `null` é a nitidez cheia da tela. */
  limit: number | null = null;
  private sum = 0;
  private n = 0;
  /** Pausas seguidas até aqui. */
  private stalls = 0;
  private full = 1;
  private good = 0;
  /** Teto e resolução de antes da prova em andamento. */
  private probe: { limit: number | null; dpr: number } | null = null;
  /** O ritmo é limitado por fora: 30 quadros por segundo é o melhor que haverá. */
  private capped = false;
  /** Já se viu que menos resolução acelera este aparelho: não precisa provar de novo. */
  private eased = false;
  private climbed = false;
  /** Resolução que já se mostrou pesada demais. */
  private heavy = Infinity;

  /** Um quadro desenhado em `dt` segundos, na resolução `dpr`. */
  tick(dt: number, dpr: number) {
    this.stalls = dt > PAUSE ? this.stalls + 1 : 0;
    if (this.stalls > 0 && this.stalls < STALLS) return;
    this.sum += dt;
    if (++this.n < (this.probe ? PROBE : WINDOW) && this.sum < LIMIT) return;
    const pace = this.sum / this.n;
    this.sum = this.n = 0;
    if (this.probe) this.conclude(pace);
    else this.judge(pace, dpr);
  }

  private conclude(pace: number) {
    const { limit, dpr } = this.probe!;
    this.probe = null;
    if (pace > SLOW) {
      this.limit = limit;
      this.capped = true;
    } else {
      this.limit = Math.max(FLOOR, dpr - STEP);
      this.eased = true;
    }
  }

  private judge(pace: number, dpr: number) {
    if (this.limit === null) this.full = dpr;
    if (!halved(pace)) this.capped = false;
    if (pace <= SLOW || this.capped) return this.climb();
    this.good = 0;
    if (this.climbed) this.heavy = dpr;
    this.climbed = false;
    if (dpr <= FLOOR) this.capped = halved(pace);
    else if (pace > PAUSE)
      this.limit = FLOOR; // um degrau só não salva quem está quase parado
    else if (halved(pace) && !this.eased) {
      this.probe = { limit: this.limit, dpr };
      this.limit = FLOOR;
    } else this.limit = Math.max(FLOOR, dpr - STEP);
  }

  /** Folga por um bom tempo: um degrau a mais, menos os que já pesaram. */
  private climb() {
    this.climbed = false;
    if (this.limit === null || ++this.good < PATIENCE) return;
    this.good = 0;
    const next = Math.min(this.full, this.limit + STEP);
    if (next >= this.heavy) return;
    this.limit = next === this.full ? null : next;
    this.climbed = true;
  }
}
