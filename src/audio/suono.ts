import type { Preferenze } from '../dati/salvataggio.ts';

export type NomeEffetto =
  | 'incastro' | 'boa' | 'errore' | 'porto' | 'sonar' | 'scudo' | 'allarme' | 'chiusa' | 'corrente' | 'siluro' | 'spruzzo' | 'vittoria';
type NomeLoop = 'tema' | 'ritmo' | 'motore';

const EFFETTI: readonly NomeEffetto[] = [
  'incastro', 'boa', 'errore', 'porto', 'sonar', 'scudo', 'allarme', 'chiusa', 'corrente', 'siluro', 'spruzzo', 'vittoria',
];
/** Correzioni di livello misurate: nessun effetto deve spiccare sugli altri all'improvviso. */
const LIVELLO: Partial<Record<NomeEffetto, number>> = { allarme: 0.55, siluro: 0.65 };
/** Il file contiene un tratto in più prima e dopo: il giro resta esatto anche con il ritardo della codifica. */
export const ANTICIPO = 0.25;
/** Tempo della musica: lo usa anche strumenti/genera-audio.ts, così file e punto di ripetizione coincidono. */
export const BPM = 126;
export const BATTUTE = 72;
/** Battute di 6/8, due movimenti ciascuna. */
export const DURATA_MUSICA = (BATTUTE * 2 * 60) / BPM;
const DURATA: Readonly<Record<NomeLoop, number>> = { tema: DURATA_MUSICA, ritmo: DURATA_MUSICA, motore: 4 };

/**
 * Musica ed effetti. Parte solo dopo un gesto del giocatore. Se l'audio è bloccato o un file manca
 * il gioco continua in silenzio: ogni suono ha un equivalente visivo.
 */
export class Suono {
  private contesto: AudioContext | null = null;
  private busMusica!: GainNode;
  private busEffetti!: GainNode;
  private readonly risorse = new Map<string, AudioBuffer>();
  private readonly livelli = new Map<NomeLoop, GainNode>();
  private readonly attivi = new Set<{ nodo: AudioBufferSourceNode; volume: GainNode }>();
  private preferenze: Preferenze;
  private readonly base: string;
  private inTraversata = false;
  private nascosta = false;
  /** Risorse che non è stato possibile caricare. */
  readonly mancanti = new Set<string>();
  avviato = false;

  constructor(base: string, preferenze: Preferenze) {
    this.base = base;
    this.preferenze = preferenze;
  }

  /** Da chiamare al primo gesto esplicito. Ripeterla non ha effetti. */
  attiva(): void {
    if (this.avviato) {
      this.riprendi();
      return;
    }
    this.avviato = true;
    try {
      this.contesto = new AudioContext();
    } catch {
      this.mancanti.add('audio');
      return;
    }
    const c = this.contesto;
    const limite = c.createDynamicsCompressor();
    limite.threshold.value = -10;
    limite.connect(c.destination);
    this.busMusica = c.createGain();
    this.busEffetti = c.createGain();
    this.busMusica.connect(limite);
    this.busEffetti.connect(limite);
    this.applicaVolumi(0);
    this.riprendi();
    for (const n of EFFETTI) void this.carica(n);
    // Tema e ritmo partono insieme, così restano sincronizzati per tutta la sessione.
    void Promise.all([this.carica('tema'), this.carica('ritmo')]).then(() => {
      const quando = c.currentTime + 0.1;
      this.giro('tema', this.busMusica, quando, 1);
      this.giro('ritmo', this.busMusica, quando, this.inTraversata ? 1 : 0);
    });
    void this.carica('motore').then(() => this.giro('motore', this.busEffetti, c.currentTime, 0));
  }

  private async carica(nome: string): Promise<void> {
    try {
      const r = await fetch(`${this.base}audio/${nome}.mp3`);
      if (!r.ok) throw new Error(String(r.status));
      this.risorse.set(nome, await this.contesto!.decodeAudioData(await r.arrayBuffer()));
    } catch {
      this.mancanti.add(nome);
    }
  }

  private giro(nome: NomeLoop, uscita: GainNode, quando: number, livello: number): void {
    const c = this.contesto!;
    const b = this.risorse.get(nome);
    if (!b) return;
    const s = c.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.loopStart = ANTICIPO;
    s.loopEnd = ANTICIPO + DURATA[nome];
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(livello, c.currentTime, 0.6);
    s.connect(g).connect(uscita);
    s.start(quando, ANTICIPO);
    this.livelli.set(nome, g);
  }

  private sfuma(nome: NomeLoop, livello: number, tempo: number): void {
    const g = this.livelli.get(nome);
    if (g && this.contesto) g.gain.setTargetAtTime(livello, this.contesto.currentTime, tempo);
  }

  private applicaVolumi(tempo = 0.08): void {
    if (!this.contesto) return;
    const { muto, musica, effetti } = this.preferenze;
    const t = this.contesto.currentTime;
    // Curva quadratica: il cursore a metà suona davvero come metà volume.
    this.busMusica.gain.setTargetAtTime(muto ? 0 : musica ** 2 * 0.9, t, tempo || 0.001);
    this.busEffetti.gain.setTargetAtTime(muto ? 0 : effetti ** 2, t, tempo || 0.001);
  }

  imposta(p: Preferenze): void {
    this.preferenze = p;
    this.applicaVolumi();
  }

  effetto(nome: NomeEffetto): void {
    const b = this.risorse.get(nome);
    if (!this.contesto || !b || this.nascosta) return;
    const nodo = this.contesto.createBufferSource();
    const volume = this.contesto.createGain();
    nodo.buffer = b;
    volume.gain.value = LIVELLO[nome] ?? 1;
    nodo.connect(volume).connect(this.busEffetti);
    const voce = { nodo, volume };
    this.attivi.add(voce);
    nodo.onended = () => this.attivi.delete(voce);
    nodo.start();
  }

  /** Aggiunge o toglie il livello ritmico, con una dissolvenza breve. */
  traversata(attiva: boolean): void {
    if (attiva === this.inTraversata) return;
    this.inTraversata = attiva;
    this.sfuma('ritmo', attiva ? 1 : 0, attiva ? 0.35 : 0.8);
  }

  motore(livello: number): void { this.sfuma('motore', livello * 0.6, livello ? 0.08 : 0.16); }

  /** Zittisce ciò che resta della prova precedente. */
  fermaProva(): void {
    this.motore(0);
    if (!this.contesto) return;
    const t = this.contesto.currentTime;
    for (const v of this.attivi) {
      v.volume.gain.setTargetAtTime(0, t, 0.03);
      v.nodo.stop(t + 0.15);
    }
    this.attivi.clear();
  }

  visibile(si: boolean): void {
    this.nascosta = !si;
    if (si) this.riprendi();
    else void this.contesto?.suspend().catch(() => {});
  }

  private riprendi(): void {
    if (!this.nascosta) void this.contesto?.resume().catch(() => {});
  }
}
