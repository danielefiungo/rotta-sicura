import type { Missione } from '../campagna/catalogo.ts';
import type { Evento, Stato, Traccia } from '../nucleo/interprete.ts';
import { esegui, statoAl } from '../nucleo/interprete.ts';
import type { Programma } from '../nucleo/programma.ts';
import type { Mappa } from '../nucleo/tipi.ts';

/** Effetti esterni: vengono chiamati una sola volta per evento, mai in revisione. */
export interface Ascoltatore {
  /** Qualcosa di visibile è cambiato: cursore, pausa, mappa, velocità. */
  cambiato?(): void;
  /** L'evento comincia a essere mostrato per la prima volta. */
  inizia?(evento: Evento, mappa: number): void;
  /** L'evento è stato mostrato per intero per la prima volta. */
  compiuto?(evento: Evento, mappa: number): void;
  /** L'ultima mappa è terminata davanti al giocatore. */
  conclusa?(vittoria: boolean): void;
}

export interface Animazione {
  readonly evento: Evento;
  readonly prima: Stato;
  readonly durata: number;
  readonly nuovo: boolean;
  trascorso: number;
}

export type Velocita = 1 | 2 | 4;

const DURATE: Readonly<Record<Evento['azione'], number>> = {
  avanza: 560, cerca: 460, spinta: 620, gira: 480, condizione: 900, ciclo: 420, fine: 350, limite: 350,
};
const DURATE_ESITO: Partial<Record<NonNullable<Evento['esito']>['tipo'], number>> = {
  attacco: 3000, bordo: 3000, ostacolo: 900, barriera: 900, arrivo: 900, portoChiuso: 800, ordine: 800,
};
const ATTESA_CAMBIO_MAPPA = 1500;

export const durataEvento = (e: Evento): number => (e.esito && DURATE_ESITO[e.esito.tipo]) ?? DURATE[e.azione];

/**
 * Cursore bidirezionale sulle tracce di una prova. Non conosce il DOM né il tempo reale:
 * riceve i millisecondi trascorsi da `avanzaTempo`.
 */
export class ControlloProva {
  readonly mappe: readonly Mappa[];
  readonly programma: Programma;
  readonly tracce: readonly Traccia[];
  revisione: boolean;
  /** Vero quando l'ultima mappa è già stata mostrata fino in fondo. */
  finita = false;
  indice = 0;
  velocita: Velocita = 1;
  animazione: Animazione | null = null;
  /** Vero durante l'esecuzione automatica. */
  inMoto = false;

  private readonly cursori: number[];
  private readonly mostrati: number[];
  private attesa: number | null = null;
  private readonly ascoltatore: Ascoltatore;
  private chiusa = false;

  constructor(missione: Pick<Missione, 'mappe'>, programma: Programma, ascoltatore: Ascoltatore = {}, soloRevisione = false) {
    this.mappe = missione.mappe;
    // Copia immutabile: la prova non può risentire di modifiche successive nell'editor.
    this.programma = structuredClone(programma) as Programma;
    this.tracce = this.mappe.map((m) => esegui(m, this.programma));
    this.ascoltatore = ascoltatore;
    this.cursori = this.mappe.map(() => 0);
    this.mostrati = this.tracce.map((t) => (soloRevisione ? t.eventi.length : 0));
    this.revisione = soloRevisione;
    this.finita = soloRevisione;
  }

  /* -------------------------------------------------------------- lettura */

  get mappa(): Mappa { return this.mappe[this.indice]!; }
  get traccia(): Traccia { return this.tracce[this.indice]!; }
  get cursore(): number { return this.cursori[this.indice]!; }
  get stato(): Stato { return statoAl(this.traccia, this.cursore); }
  /** Evento in corso, oppure l'ultimo compiuto. */
  get eventoCorrente(): Evento | null {
    return this.animazione?.evento ?? this.traccia.eventi[this.cursore - 1] ?? null;
  }
  get inPausa(): boolean { return !this.inMoto && !this.animazione; }
  get aFineTraccia(): boolean { return this.cursore >= this.traccia.eventi.length; }
  get ultimaMappa(): boolean { return this.indice === this.mappe.length - 1; }
  get vittoria(): boolean { return this.tracce.every((t) => t.esito.tipo === 'arrivo'); }

  get puoIndietro(): boolean { return this.inPausa && this.cursore > 0 && !this.chiusa; }
  get puoPasso(): boolean {
    return this.inPausa && !this.chiusa && (!this.aFineTraccia || (!this.revisione && !this.ultimaMappa));
  }
  /** Una mappa ha un esito visibile solo dopo che il suo ultimo evento è stato mostrato. */
  esitoMostrato(i: number): Traccia['esito'] | null {
    const t = this.tracce[i]!;
    const inCorso = i === this.indice && this.animazione?.nuovo ? 1 : 0;
    return this.mostrati[i]! - inCorso >= t.eventi.length ? t.esito : null;
  }
  /** La mappa è già stata mostrata almeno in parte. */
  mappaRaggiunta(i: number): boolean { return this.revisione || i <= this.indice; }

  /* -------------------------------------------------------------- comandi */

  riprendi(): void {
    if (this.chiusa || (this.revisione && this.aFineTraccia)) return;
    if (!this.revisione && this.finita) return;
    this.inMoto = true;
    this.notifica();
  }

  /** L'azione elementare in corso viene completata, poi la barca si ferma. */
  pausa(): void {
    this.inMoto = false;
    this.attesa = null;
    this.notifica();
  }

  /** Mostra una sola azione osservabile e resta in pausa. */
  passo(): void {
    if (!this.puoPasso) return;
    if (this.aFineTraccia) this.mappaSuccessiva();
    else this.avvia();
    this.notifica();
  }

  indietro(): void {
    if (!this.puoIndietro) return;
    this.cursori[this.indice] = this.cursore - 1;
    this.notifica();
  }

  dallInizio(): void {
    if (!this.puoIndietro) return;
    this.cursori[this.indice] = 0;
    this.notifica();
  }

  impostaVelocita(v: Velocita): void {
    this.velocita = v;
    this.notifica();
  }

  /** Apre la traccia in sola lettura. Gli eventi rivisti non producono effetti. */
  apriRevisione(indice: number, daFine: boolean): void {
    if (!this.finita) return;
    this.revisione = true;
    this.inMoto = false;
    this.scegliMappa(indice, daFine);
  }

  scegliMappa(indice: number, daFine = false): void {
    if (!this.revisione || !this.mappe[indice]) return;
    this.animazione = null;
    this.inMoto = false;
    this.indice = indice;
    this.cursori[indice] = daFine ? this.tracce[indice]!.eventi.length : 0;
    this.notifica();
  }

  /** Interrompe tutto. Dopo la chiusura nessun effetto può più partire. */
  chiudi(): void {
    this.chiusa = true;
    this.inMoto = false;
    this.animazione = null;
    this.attesa = null;
  }

  /* ---------------------------------------------------------------- tempo */

  avanzaTempo(ms: number): void {
    if (this.chiusa) return;
    let resto = ms * this.velocita;
    // Più azioni brevi possono concludersi nello stesso fotogramma: nessuna viene saltata.
    while (resto > 0 && !this.chiusa) {
      if (this.animazione) {
        const manca = this.animazione.durata - this.animazione.trascorso;
        if (resto < manca) {
          this.animazione.trascorso += resto;
          return;
        }
        resto -= manca;
        this.completa();
      } else if (this.attesa !== null) {
        if (resto < this.attesa) {
          this.attesa -= resto;
          return;
        }
        resto -= this.attesa;
        this.attesa = null;
        this.mappaSuccessiva();
        this.notifica();
      } else if (this.inMoto) {
        if (!this.aFineTraccia) this.avvia();
        else if (!this.revisione && !this.ultimaMappa) this.attesa = ATTESA_CAMBIO_MAPPA;
        else {
          this.inMoto = false;
          this.notifica();
          return;
        }
      } else return;
    }
  }

  private avvia(): void {
    const evento = this.traccia.eventi[this.cursore]!;
    const nuovo = !this.revisione && this.cursore >= this.mostrati[this.indice]!;
    this.animazione = { evento, prima: this.stato, durata: durataEvento(evento), nuovo, trascorso: 0 };
    if (nuovo) {
      this.mostrati[this.indice] = this.cursore + 1;
      this.ascoltatore.inizia?.(evento, this.indice);
    }
    this.notifica();
  }

  private completa(): void {
    const { evento, nuovo } = this.animazione!;
    this.animazione = null;
    this.cursori[this.indice] = this.cursore + 1;
    if (nuovo) this.ascoltatore.compiuto?.(evento, this.indice);
    if (this.chiusa) return;
    if (this.aFineTraccia && this.ultimaMappa && !this.revisione && !this.finita) {
      this.finita = true;
      this.inMoto = false;
      this.ascoltatore.conclusa?.(this.vittoria);
    }
    this.notifica();
  }

  private mappaSuccessiva(): void {
    this.indice++;
    this.cursori[this.indice] = 0;
  }

  private notifica(): void {
    if (!this.chiusa) this.ascoltatore.cambiato?.();
  }
}
