import type { Dati } from './salvataggio.ts';
import { VersioneFutura, datiIniziali, leggiDati } from './salvataggio.ts';

export type Motivo = 'illeggibile' | 'futura' | 'nonDisponibile' | 'piena';
type Deposito = Pick<Storage, 'getItem' | 'setItem'>;

const RITARDO = 400;

/** La chiave distingue il gioco e il percorso di pubblicazione: due copie sullo stesso dominio non si mescolano. */
export const chiavePer = (percorso: string): string => `rotta-sicura:${percorso.replace(/[^/]*$/, '')}`;

/**
 * Progressi in memoria e nel browser. Se i dati esistenti non si possono leggere non vengono mai
 * sovrascritti: il gioco continua in memoria finché il giocatore non sceglie altrimenti.
 */
export class Archivio {
  dati: Dati;
  /** Motivo per cui i progressi sono temporanei, null se il salvataggio funziona. */
  problema: Motivo | null = null;
  /** Testo originale non leggibile, da poter scaricare. */
  originale: string | null = null;
  private readonly deposito: Deposito | null;
  private readonly chiave: string;
  private readonly alProblema: () => void;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(prendi: () => Deposito, chiave: string, alProblema: () => void = () => {}) {
    this.chiave = chiave;
    this.alProblema = alProblema;
    this.dati = datiIniziali();
    let deposito: Deposito | null = null;
    let testo: string | null = null;
    try {
      deposito = prendi();
      testo = deposito.getItem(chiave);
    } catch {
      deposito = null;
      this.problema = 'nonDisponibile';
    }
    this.deposito = deposito;
    if (testo === null) return;
    try {
      this.dati = leggiDati(testo);
    } catch (e) {
      this.problema = e instanceof VersioneFutura ? 'futura' : 'illeggibile';
      this.originale = testo;
    }
  }

  get protetto(): boolean { return this.originale !== null; }

  /** `subito` per vittorie, sblocchi e preferenze; altrimenti la scrittura attende una breve pausa. */
  aggiorna(f: (d: Dati) => Dati, quando: 'subito' | 'traPoco' = 'subito'): void {
    this.dati = f(this.dati);
    if (quando === 'subito') this.scrivi();
    else {
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => this.scrivi(), RITARDO);
    }
  }

  /** Completa una scrittura in attesa, per esempio quando si lascia la pagina. */
  completa(): void {
    if (this.timer) this.scrivi();
  }

  private scrivi(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.deposito || this.protetto) return;
    const prima = this.problema;
    try {
      this.deposito.setItem(this.chiave, JSON.stringify(this.dati));
      this.problema = null;
    } catch {
      this.problema = 'piena';
    }
    if (this.problema !== prima) this.alProblema();
  }

  /** Sostituzione voluta dal giocatore, dopo conferma: vale anche se i dati precedenti erano illeggibili. */
  sostituisci(d: Dati): void {
    this.dati = d;
    if (this.protetto) {
      this.originale = null;
      this.problema = null;
    }
    this.scrivi();
  }

  azzera(): void { this.sostituisci(datiIniziali(this.dati.preferenze)); }
  esporta(): string { return JSON.stringify(this.dati, null, 2); }
}
