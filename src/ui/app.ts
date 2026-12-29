import { Suono } from '../audio/suono.ts';
import { missionePerId } from '../campagna/catalogo.ts';
import { Archivio, chiavePer } from '../dati/archivio.ts';
import type { Preferenze } from '../dati/salvataggio.ts';
import { avviso } from './dialoghi.ts';
import { Gioco } from './gioco.ts';
import { Palco } from './palco.ts';
import type { Navigazione } from './schermate.ts';
import { finestraAudio, finestraOpzioni, schermataCasa, schermataMissioni } from './schermate.ts';

/** Millisecondi fra un fotogramma e l'altro: fluido durante la prova, metà quando si muovono solo mare e gabbiani. */
const VIVACE = 1000 / 60;
const QUIETO = 1000 / 30;
/** Per quanto si resta al passo vivace dopo l'ultimo movimento: le transizioni finiscono fluide. */
const STRASCICO = 1200;

type Schermata = 'casa' | 'missioni' | 'gioco';

/** Collega archivio, suono, scena e schermate. Un solo ciclo di fotogrammi per tutta la pagina. */
export class App {
  private readonly radice: HTMLElement;
  private readonly archivio: Archivio;
  private readonly suono: Suono;
  private readonly palco = new Palco();
  private readonly gioco: Gioco;
  private readonly nav: Navigazione;
  private schermata: Schermata = 'casa';
  private prima = 0;
  private vivaceFino = 0;

  constructor(radice: HTMLElement) {
    this.radice = radice;
    this.archivio = new Archivio(() => localStorage, chiavePer(location.pathname), () => {
      avviso('Attenzione: i progressi ora sono temporanei. Esportali dalle Impostazioni.');
      if (this.schermata === 'casa') this.vai('casa');
    });
    this.suono = new Suono(import.meta.env.BASE_URL, this.archivio.dati.preferenze);
    const apri = (id: string): void => this.apri(id);
    this.nav = {
      archivio: this.archivio,
      casa: () => this.vai('casa'), missioni: () => this.vai('missioni'),
      opzioni: () => finestraOpzioni(this.nav, this.suono.mancanti),
      apri,
      rivedi: (m, p) => { this.entraInGioco(() => this.gioco.apriRevisione(m, p)); },
      carica: (m, p, nome) => {
        this.apri(m.id);
        void this.gioco.caricaSoluzione(p, nome);
      },
      preferenze: (p) => this.preferenze(p),
      ricarica: () => {
        this.suono.imposta(this.archivio.dati.preferenze);
        this.palco.griglia(this.archivio.dati.preferenze.griglia);
        this.vai('casa');
      },
    };
    this.gioco = new Gioco({
      archivio: this.archivio, suono: this.suono, palco: this.palco,
      casa: () => this.vai('casa'), apriMissione: apri,
      missioni: (id) => {
        this.vai('missioni');
        this.radice.querySelector(`[data-missione="${id}"]`)?.scrollIntoView({ block: 'center' });
      },
      audio: () => finestraAudio(this.nav, this.suono.mancanti),
    });
    this.palco.griglia(this.archivio.dati.preferenze.griglia);
    this.eventi();
    this.vai('casa');
    requestAnimationFrame((t) => this.fotogramma(t));
  }

  private eventi(): void {
    // L'audio parte solo dopo un gesto; i tentativi successivi riattivano un contesto sospeso.
    const gesto = (): void => this.suono.attiva();
    addEventListener('pointerup', gesto);
    addEventListener('keydown', gesto);
    document.addEventListener('visibilitychange', () => {
      const visibile = document.visibilityState === 'visible';
      this.suono.visibile(visibile);
      if (!visibile) {
        this.gioco.nascosta();
        this.archivio.completa();
      }
    });
    addEventListener('pagehide', () => this.archivio.completa());
  }

  private preferenze(p: Partial<Preferenze>): void {
    this.archivio.aggiorna((d) => ({ ...d, preferenze: { ...d.preferenze, ...p } }));
    this.suono.imposta(this.archivio.dati.preferenze);
    this.palco.griglia(this.archivio.dati.preferenze.griglia);
    if (this.schermata === 'gioco') this.gioco.ridisegnaBarra();
  }

  private vai(s: Schermata): void {
    if (this.schermata === 'gioco') this.gioco.chiudi();
    this.archivio.completa();
    this.schermata = s;
    document.body.dataset.schermata = s;
    if (s === 'casa') {
      this.palco.cartolina();
      this.radice.replaceChildren(schermataCasa(this.nav, this.palco.elemento));
    } else if (s === 'missioni') this.radice.replaceChildren(schermataMissioni(this.nav));
    this.radice.querySelector<HTMLElement>('h1')?.scrollIntoView({ block: 'nearest' });
  }

  private apri(id: string): void {
    const m = missionePerId(id);
    if (!m || !this.archivio.dati.missioni[id]!.sbloccata) return;
    this.entraInGioco(() => this.gioco.apri(m));
  }

  private entraInGioco(f: () => void): void {
    this.schermata = 'gioco';
    document.body.dataset.schermata = 'gioco';
    this.radice.replaceChildren(this.gioco.radice);
    f();
  }

  private fotogramma(t: number): void {
    requestAnimationFrame((x) => this.fotogramma(x));
    if (this.schermata === 'gioco' && this.gioco.inMoto) this.vivaceFino = t + STRASCICO;
    const intervallo = t < this.vivaceFino ? VIVACE : QUIETO;
    // Gli schermi veloci chiamano anche 120 volte al secondo: i fotogrammi in più si saltano.
    if (t - this.prima < intervallo - 6) return;
    // Dopo una sosta lunga si riparte da dove la barca era, senza salti.
    const dt = Math.min(100, t - this.prima);
    this.prima = t;
    if (this.schermata === 'gioco') this.gioco.fotogramma(dt);
    if (this.schermata === 'gioco' || this.schermata === 'casa') this.palco.disegna(t, intervallo);
  }
}
