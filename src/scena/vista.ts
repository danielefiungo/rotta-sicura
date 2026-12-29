import * as THREE from 'three';
import { TINTE } from '../grafica/icone.ts';
import type { Esito, Evento, Stato } from '../nucleo/interprete.ts';
import { statoIniziale, versoCorrente } from '../nucleo/interprete.ts';
import type { Boa, Cella, Direzione, Mappa } from '../nucleo/tipi.ts';
import { VETTORI, chiave, ruota, stessaCella } from '../nucleo/tipi.ts';
import {
  ASTA, Fusione, GEOMETRIE_FISSE, creaAnello, creaBandiera, creaBoa, creaChiusa, creaMotoscafo, creaPenombra, creaPontile, creaSiluro,
  creaSommergibile, creaTarga, decora, tela, texturaTarga,
} from './modelli.ts';
import { RIFLESSI, Specchio, creaAcqua, creaCielo } from './acqua.ts';
import { creaNuvole, creaVolta } from './cartolina.ts';
import type { Masso } from './rocce.ts';
import { creaMassi } from './rocce.ts';
import { caso } from './rumore.ts';
import type { Pianta, Tema } from './temi.ts';
import type { Campo, Impronta } from './terreno.ts';
import { RIVA, costaIn, creaCampo, creaCiuffi, creaTerra, isolotti, prato, quota, spiaggia, sponde } from './terreno.ts';
import type { Vita } from './vita.ts';
import { GEOMETRIE_VITA, creaVita } from './vita.ts';

/** Ciò che la scena deve mostrare. Nessuna regola viene ricalcolata qui: tutto arriva dalla traccia. */
export interface Quadro {
  readonly stato: Stato;
  /** Posizioni già percorse, partenza compresa. */
  readonly scia: readonly Cella[];
  /** Ultimo evento compiuto, per la casella critica. */
  readonly evento: Evento | null;
  /** Vero prima di salpare: mostra la freccia di orientamento. */
  readonly inPartenza: boolean;
}

const MAGENTA = '#c2257a';
const SPENTO = '#4f7f86';
const VERDE_PORTO = '#1f9a5b';
/** Mare visibile oltre le caselle: lì stanno i punti cardinali e lì colpiscono i sommergibili di pattuglia. */
const FASCIA = 0.62;
const GRADI = Math.PI / 180;
/** Quanto la vista è alta sul mare. Dove i canali sono stretti sale, per non perdere caselle dietro le isole. */
const BASSA = 29 * GRADI;
const ALTA = 35 * GRADI;
/** Dal pontile di fronte, per la schermata iniziale. */
const RADENTE = 14 * GRADI;
/** Oltre questo numero di isole la mappa è fatta di canali. */
const CANALI = 24;

/** Pixel della scena per ogni pixel di pagina, al massimo. Testi e pulsanti sono HTML e restano alla nitidezza dello schermo. */
const NITIDEZZA = 1.5;
/** Oltre questi pixel la nitidezza in più non si vede ma si paga: riguarda solo gli schermi molto grandi. */
const PIXEL = 8e6;
/**
 * I riflessi sono piegati dalle onde: basta un'immagine piccola, rifatta ogni tanto (`scala` e `minimo` in pixel di pagina,
 * `ogni` in millisecondi) e quando la barca si è mossa di `scarto` caselle: alle velocità alte il riflesso non resta indietro.
 */
const RIFLESSO = { scala: 0.4, minimo: 480, ogni: 120, scarto: 0.12 } as const;
/** Fotogrammi completi dopo un cambiamento: bastano perché ogni transizione arrivi in fondo. */
const RIFINITURA = 12;

/** Il pontile sta sul lato della cella da cui non si arriva. */
const MOLO_Z = -0.37;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const dolce = (t: number): number => t * t * (3 - 2 * t);
const fase = (t: number, a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a)));

interface VistaBoa {
  readonly boa: Boa;
  readonly gruppo: THREE.Group;
  readonly corpo: THREE.Mesh;
  readonly anello: THREE.Mesh | null;
  readonly anelloFatto: THREE.Mesh | null;
  readonly spunta: THREE.Sprite;
  readonly targa: THREE.Sprite | null;
  /** 0 al centro della cella, 1 spostata nell'angolo per lasciare vedere la barca. */
  lato: number;
}

/** Rettangolo in pixel del canvas. */
export interface Riquadro { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** La scena in Three.js: geometrie, inquadratura e animazioni. */
export class Vista {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scena = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly specchio = new Specchio();
  private readonly sole = new THREE.DirectionalLight('#fff0d2', 3.1);
  private readonly calmo = matchMedia('(prefers-reduced-motion: reduce)');
  private mondo = new THREE.Group();
  private mappa: Mappa | null = null;

  private barca = new THREE.Group();
  private readonly scafo = creaMotoscafo();
  private freccia!: THREE.Mesh;
  private ondaPoppa!: THREE.Mesh;
  private acqua: ReturnType<typeof creaAcqua> | null = null;
  private boe: VistaBoa[] = [];
  private chiuse: { id: string; ante: [THREE.Object3D, THREE.Object3D]; targa: THREE.Sprite; apertura: number }[] = [];
  private correnti: { id: string; perno: THREE.Group; freccia: THREE.Mesh; angolo: number }[] = [];
  private sub: { id: string; corpo: THREE.Mesh; attiva: THREE.Group; spenta: THREE.Group; targa: THREE.Sprite; cella: Cella } | null = null;
  private porto!: { targa: THREE.Sprite; rossa: THREE.Mesh; verde: THREE.Mesh; alzata: number; aperto: boolean };
  private scia = new THREE.Group();
  private critica!: THREE.Group;
  private siluro = creaSiluro();
  private bolle = new THREE.Group();
  /** Il sommergibile che punisce chi lascia la mappa, e quelli che si intravedono al largo. */
  private predone = creaSommergibile();
  private pattuglia: THREE.Group[] = [];
  private spruzzi = new THREE.Group();
  private vita: Vita | null = null;

  private riquadro: { w: number; h: number; libero: Riquadro } | null = null;
  private quadro: Quadro | null = null;
  private moto: { evento: Evento; prima: Stato; t: number } | null = null;
  private grigliaVoluta = 1;
  private cartolina = false;
  private subito = true;
  private ultimo = 0;
  private posa = { elevazione: BASSA, distanza: 20 };
  /** Fotogrammi lenti consecutivi: se si accumulano la scena rinuncia a qualche finezza. */
  private lenti = 0;
  private qualita = 2;
  /** Fotogrammi da disegnare per intero perché qualcosa è cambiato. A zero si muove solo il mare. */
  private rifai = RIFINITURA;
  /** Posizioni di chi fa ombra all'ultimo calcolo delle ombre. Null: vanno rifatte. */
  private ombre: readonly number[] | null = null;
  /** Quando sono stati ridisegnati i riflessi. */
  private specchiato = -Infinity;
  /** Posizione e direzione della barca nell'ultimo riflesso. */
  private readonly riflessa = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    canvas.addEventListener('webglcontextrestored', () => {
      this.rifai = RIFINITURA;
      this.specchiato = -Infinity;
      this.ombre = null;
    });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.scena.environment = creaCielo(this.renderer);
    this.scena.environmentIntensity = 0.62;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.sole.castShadow = true;
    this.sole.shadow.mapSize.set(2048, 2048);
    this.sole.shadow.radius = 3.2;
    this.sole.shadow.normalBias = 0.03;
    const cielo = new THREE.HemisphereLight('#eaf6ff', '#8cc4bd', 0.95);
    for (const luce of [cielo, this.sole]) luce.layers.enable(RIFLESSI);
    this.scena.add(cielo, this.sole, this.sole.target, this.mondo);
    for (const o of [this.scafo, this.siluro, this.predone]) senzaOmbra(o);
  }

  /* --------------------------------------------------------- costruzione */

  private posto(c: Cella, y = 0): THREE.Vector3 {
    const m = this.mappa!;
    return new THREE.Vector3(c.x - (m.larghezza - 1) / 2, y, -(c.y - (m.altezza - 1) / 2));
  }

  /** Con `cartolina` la scena è da guardare: niente segni di gioco, vista dal pelo dell'acqua e cielo all'orizzonte. */
  carica(m: Mappa, base: Tema, cartolina = false): void {
    this.libera();
    this.mappa = m;
    this.cartolina = cartolina;
    // Fra i canali le isole restano basse: la barca non sparisce mai dietro la riva.
    const tema: Tema = m.isole.length > CANALI ? { ...base, altezza: base.altezza * 0.66 } : base;
    this.mondo = new THREE.Group();
    this.scena.add(this.mondo);
    const fuori = isolotti(m);
    // Isole con barca, boe, molo o pericoli subito a nord: più basse e senza alberi, per non coprirli.
    const prua = VETTORI[m.partenza.prua]!;
    const occupate = new Set([m.partenza, { x: m.partenza.x + prua.x, y: m.partenza.y + prua.y }, m.molo, ...m.boe, ...m.barriere, ...m.correnti, ...m.sommergibili.flatMap((s) => s.zona)].map(chiave));
    const basse = new Set(m.isole.filter((c) => occupate.has(`${c.x},${c.y + 1}`)).map(chiave));
    const campo = creaCampo(m, fuori, basse, tema);
    this.acqua = creaAcqua(m, campo, tema);
    this.acqua.material.uniforms.griglia!.value = cartolina ? 0 : this.grigliaVoluta;
    this.acqua.material.uniforms.specchio!.value = this.specchio.bersaglio.texture;
    this.mondo.add(this.acqua);
    const nebbia = new THREE.Color(tema.nebbia);
    this.renderer.setClearColor(nebbia, 1);
    this.scena.fog = new THREE.Fog(nebbia, 30, 60);
    const ombre = new THREE.Mesh(new THREE.PlaneGeometry(m.larghezza + 16, m.altezza + 16).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.4, color: '#003646' }));
    ombre.position.y = 0.004;
    ombre.receiveShadow = true;
    ombre.renderOrder = -1;
    this.mondo.add(ombre);
    const impronte = this.decorazioni(m, fuori, tema, campo, basse);
    this.mondo.add(riflesso(creaTerra(m, campo, tema, impronte)), creaCiuffi(m, campo, tema, [...m.isole, ...fuori]));
    const massi = creaMassi([...sponde(m, campo, fuori, tema, basse), ...this.scogli(m)], tema);
    if (massi) this.mondo.add(riflesso(massi));
    if (cartolina) this.mondo.add(creaVolta(tema), creaNuvole());
    else this.cardinali(m);
    this.zone(m);
    this.collegamenti(m);
    this.oggetti(m);

    this.scia = new THREE.Group();
    this.bolle = new THREE.Group();
    this.spruzzi = new THREE.Group();
    for (let i = 0; i < 26; i++) this.spruzzi.add(new THREE.Mesh(GOCCIA, SCHIUMA));
    for (let i = 0; i < 22; i++) this.bolle.add(new THREE.Mesh(DISCO, SCHIUMA_PIANA));
    this.mondo.add(this.scia, this.bolle, this.spruzzi, riflesso(this.siluro), riflesso(this.predone));
    this.predone.visible = false;
    if (!cartolina) this.alLargo();
    this.vita = creaVita(m, riflesso);
    this.mondo.add(this.vita.gruppo);

    this.barca = new THREE.Group();
    this.barca.add(this.scafo);
    this.freccia = frecciaPiatta('#ffffff', '#f26a1b');
    // Sempre in primo piano: né la prua né una boa vicina devono nascondere la direzione di partenza.
    const mat = this.freccia.material as THREE.MeshBasicMaterial;
    mat.depthTest = false;
    mat.transparent = true;
    this.freccia.renderOrder = 12;
    this.ondaPoppa = new THREE.Mesh(scafoDiSchiuma(), SCHIUMA_PIANA.clone());
    this.ondaPoppa.position.y = 0.012;
    this.ondaPoppa.renderOrder = 2;
    this.barca.add(this.freccia, this.ondaPoppa, creaPenombra(0.62, 1.25, 0.6));
    riflesso(this.scafo);
    this.mondo.add(this.barca);

    this.critica = segnoCritico();
    this.mondo.add(this.critica);
    const r = Math.hypot(m.larghezza, m.altezza) / 2 + 3;
    this.sole.position.set(-r * 1.15, r * 1.6, r * 0.95);
    Object.assign(this.sole.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 5 });
    this.sole.shadow.camera.updateProjectionMatrix();
    this.moto = null;
    this.subito = true;
    this.ombre = null;
    this.mostra({ stato: statoIniziale(m), scia: [m.partenza], evento: null, inPartenza: true });
    this.ridimensiona();
  }

  private libera(): void {
    this.scena.remove(this.mondo);
    this.mondo.traverse((o) => {
      if (o instanceof THREE.Mesh && !CONDIVISE.has(o.geometry) && !this.scafo.children.includes(o) && o !== this.siluro && o !== this.predone) o.geometry.dispose();
    });
    this.pattuglia = [];
    this.acqua?.material.uniforms.campo!.value.dispose();
    this.acqua?.material.dispose();
    this.boe = [];
    this.chiuse = [];
    this.correnti = [];
    this.sub = null;
  }

  /** Piante e monumenti. Restituisce dove poggiano, così il prato si scurisce sotto di loro. */
  private decorazioni(m: Mappa, fuori: readonly Cella[], tema: Tema, campo: Campo, basse: ReadonlySet<string>): Impronta[] {
    const f = new Fusione();
    const impronte: Impronta[] = [];
    const isole = new Set(m.isole.map(chiave));
    const seme = [...m.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
    const metti = (p: Pianta, x: number, y: number, k: number, taglia: number): void => {
      decora(f, p, tema, x - m.larghezza / 2, quota(campo, tema, x, y) - 0.015, m.altezza / 2 - y, k, taglia);
      if (p !== 'fiori' && p !== 'conchiglie') impronte.push({ x, y, r: ({ palme: 0.26, pini: 0.3, pino: 0.24, vulcano: 0.4, cupola: 0.3 } as Partial<Record<Pianta, number>>)[p] ?? 0.2 });
    };
    const pianta = (p: Pianta, c: Cella, dx: number, dz: number, k: number, taglia: number): void => {
      // Dove c'è spiaggia il verde si raccoglie dalla parte opposta alla riva.
      const s = spiaggia(campo, c.x + 0.5, c.y + 0.5);
      metti(p, c.x + 0.5 + dx - RIVA.x * 0.6 * s, c.y + 0.5 - dz - RIVA.y * 0.6 * s, k, taglia);
    };
    /** Un punto di sabbia asciutta dentro la cella, se c'è. */
    const sullaSabbia = (c: Cella, k: number): readonly [number, number] | null => {
      const punti = [[0.27, -0.26], [-0.22, -0.31], [0.05, -0.31], [0.32, 0.02], [0.3, 0.24]] as const;
      for (let i = 0; i < punti.length; i++) {
        const [dx, dy] = punti[(i + Math.floor(k * punti.length)) % punti.length]!;
        const [x, y] = [c.x + 0.5 + dx, c.y + 0.5 + dy];
        const costa = costaIn(campo, x, y);
        if (spiaggia(campo, x, y) > 0.7 && costa > 0.72 && prato(campo, x, y) < 0.35) return [x, y];
      }
      return null;
    };
    const arreda = (c: Cella, i: number, taglia: number): void => {
      const dove = sullaSabbia(c, caso(i, seme, 21));
      if (dove) metti(tema.arenile[Math.floor(caso(i, seme, 22) * tema.arenile.length)]!, dove[0], dove[1], i * 23 + seme, taglia);
    };
    // Il monumento sta sulla cella più interna: non sporge mai sull'acqua.
    const vicini = (c: Cella): number => VETTORI.filter((v) => isole.has(`${c.x + v.x},${c.y + v.y}`)).length;
    const speciale = [...m.isole].sort((a, b) => Number(basse.has(chiave(a))) - Number(basse.has(chiave(b))) || vicini(b) - vicini(a) || b.y - a.y || a.x - b.x)[0];
    const ALTE: readonly Pianta[] = ['palma', 'palme', 'pino', 'pini', 'antenna'];
    const piccola: Pianta = tema.piante.some((p) => p === 'palma' || p === 'palme') ? 'palma' : 'pino';
    let antenne = 0;
    m.isole.forEach((c, i) => {
      // Una pianta alta nasconderebbe la casella di mare alle sue spalle: lì cresce solo verde basso.
      const terra = (y: number): boolean => !this.dentro(c.x, y) || isole.has(`${c.x},${y}`);
      const libero = terra(c.y + 1);
      // Anche due caselle più a nord deve esserci terra, altrimenti la chioma copre il mare dietro l'isola.
      const slancio = terra(c.y + 2) ? 1.15 : 0.82;
      if (c === speciale) {
        pianta(tema.speciale, c, 0, 0.04, seme, libero ? 1.12 : 0.78);
        return;
      }
      // Sulle mappe quasi tutte di terra il verde si dirada, così i canali restano in primo piano.
      if (m.isole.length > CANALI && caso(i, seme, 1) < 0.4) return;
      let scelta = tema.piante[Math.floor(caso(i, seme, 4) * tema.piante.length)]!;
      if (scelta === 'antenna' && ++antenne > 2) scelta = 'fiori';
      // Davanti al monumento niente di alto.
      if (speciale && c.x === speciale.x && c.y === speciale.y - 1) scelta = 'cespuglio';
      const dx = (caso(i, seme, 2) - 0.5) * 0.14;
      const bassa = basse.has(chiave(c));
      // Con mare aperto alle spalle una pianta piccola va bene.
      if (ALTE.includes(scelta) && !libero) pianta(bassa ? 'cespuglio' : piccola, c, dx, 0.1, i * 13 + seme, bassa ? 0.85 : 0.62);
      else if (scelta === 'casa' && bassa) pianta('cespuglio', c, dx, 0.08, i * 13 + seme, 0.85);
      else pianta(scelta, c, dx, 0.03 + caso(i, seme, 3) * 0.06, i * 13 + seme, scelta === 'casa' ? 1.25 : ALTE.includes(scelta) ? slancio : 1.1);
      if (scelta !== 'fiori' && caso(i, seme, 7) > 0.55) pianta('fiori', c, -dx * 0.5, 0.16, i * 17 + seme, 1);
      if (m.isole.length <= CANALI || caso(i, seme, 8) > 0.6) arreda(c, i, 1);
    });
    // Fuori dalla mappa non c'è niente da coprire: gli alberi possono essere grandi, e c'è un paese col suo faro.
    fuori.forEach((c, i) => {
      const q = i + 300;
      if (i === 5) {
        pianta('faro', c, 0.05, -0.05, q, 1.75);
        return;
      }
      if (i === 4 || i === 6 || i === 1) {
        pianta('casa', c, -0.16, 0.12, q * 13 + seme, 1.45);
        pianta('casa', c, 0.2, -0.1, q * 11 + seme, 1.3);
        arreda(c, q, 1.25);
        return;
      }
      const grande = tema.piante.find((p) => p === 'palme' || p === 'pini') ?? 'pini';
      pianta(caso(q, seme, 4) > 0.3 ? grande : caso(q, seme, 9) > 0.5 ? 'pino' : 'palma', c, (caso(q, seme, 2) - 0.5) * 0.2, (caso(q, seme, 3) - 0.6) * 0.2, q * 13 + seme, 1.4);
      pianta(caso(q, seme, 5) > 0.5 ? 'cespuglio' : 'fiori', c, caso(q, seme, 6) > 0.5 ? 0.27 : -0.27, 0.2, q * 7 + seme, 1.1);
      arreda(c, q, 1.25);
    });
    if (!f.vuota) this.mondo.add(riflesso(f.mesh()));
    return impronte;
  }

  private dentro(x: number, y: number): boolean { return x >= 0 && y >= 0 && x < this.mappa!.larghezza && y < this.mappa!.altezza; }

  /** Qualche scoglio sparso al largo. */
  private scogli(m: Mappa): Masso[] {
    const l = m.larghezza / 2;
    const h = m.altezza / 2;
    return [[-l - 2.3, h * 0.5], [l + 2.2, h * 0.75], [l + 2.55, h * 0.62], [-l * 0.5, h + 2.1], [-l * 0.5 + 0.42, h + 2.2], [l * 0.55, -h - 2.4], [l * 0.55 + 0.45, -h - 2.25], [-l - 2.2, -h * 0.55]]
      .map(([x, z], i) => ({ x: x!, z: z!, y: 0, r: 0.19 + caso(i, 41) * 0.14, alto: 0.2 + caso(i, 42) * 0.16, seme: 400 + i * 17 }));
  }

  /** I punti cardinali, scritti sull'acqua. Il limite della mappa non ha altri segni: lo dice solo la griglia. */
  private cardinali(m: Mappa): void {
    const lettera = (testo: string, x: number, z: number): void => {
      const t = tela(`cardinale:${testo}`, 128, 128, (c) => {
        c.font = '700 104px Andika, sans-serif';
        c.textAlign = 'center';
        c.lineWidth = 12;
        c.lineJoin = 'round';
        c.strokeStyle = 'rgba(0,60,78,.55)';
        c.strokeText(testo, 64, 100);
        c.fillStyle = '#ffffff';
        c.fillText(testo, 64, 100);
      });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.52).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: testo === 'N' ? 1 : 0.72, depthWrite: false }));
      p.position.set(x, 0.02, z);
      p.renderOrder = 1;
      this.mondo.add(p);
    };
    const [l, h] = [m.larghezza / 2, m.altezza / 2];
    lettera('N', 0, -h - 0.36);
    lettera('S', 0, h + 0.36);
    lettera('E', l + 0.34, 0);
    lettera('O', -l - 0.34, 0);
  }

  /** Due sagome sommerse che girano al largo: chi esce dalla mappa sa già che cosa lo aspetta. */
  private alLargo(): void {
    this.pattuglia = [0, 1].map(() => {
      const g = new THREE.Group();
      const corpo = creaSommergibile();
      corpo.position.y = -0.12;
      const scia = new THREE.Mesh(BAFFI, SCHIUMA_PIANA);
      scia.position.set(0.1, 0.014, 0);
      scia.renderOrder = 2;
      g.add(riflesso(senzaOmbra(corpo)), creaPenombra(1.05, 0.36, 0.7), scia);
      this.mondo.add(g);
      return g;
    });
  }

  /** Giro largo attorno alla mappa, sempre alla stessa distanza dalle caselle. */
  private rottaAlLargo(s: number): THREE.Vector3 {
    const l = this.mappa!.larghezza / 2 + 1.45;
    const h = this.mappa!.altezza / 2 + 1.4;
    const lungo = 4 * (l + h);
    const media = new THREE.Vector3();
    // La media di più punti arrotonda gli angoli.
    for (let i = -3; i <= 3; i++) {
      let q = (((s + i * 0.28) % lungo) + lungo) % lungo;
      if (q < 2 * l) media.add(new THREE.Vector3(-l + q, 0, -h));
      else if ((q -= 2 * l) < 2 * h) media.add(new THREE.Vector3(l, 0, -h + q));
      else if ((q -= 2 * h) < 2 * l) media.add(new THREE.Vector3(l - q, 0, h));
      else media.add(new THREE.Vector3(-l, 0, h - (q - 2 * l)));
    }
    return media.divideScalar(7);
  }

  /** Celle sorvegliate, delimitate come le aree vietate sulle carte nautiche. */
  private zone(m: Mappa): void {
    const s = m.sommergibili[0];
    if (!s) return;
    const dentro = new Set(s.zona.map(chiave));
    const disegna = (colore: string, bordoColore: string, trattini: number, pieno: number, campitura: number): THREE.Group => {
      const g = new THREE.Group();
      const righe = tela(`campitura:${colore}`, 64, 64, (c) => {
        c.fillStyle = colore;
        c.globalAlpha = 0.55;
        c.fillRect(0, 0, 64, 64);
        c.globalAlpha = 1;
        c.strokeStyle = colore;
        c.lineWidth = 7;
        for (let i = -64; i < 128; i += 32) {
          c.beginPath();
          c.moveTo(i, 68);
          c.lineTo(i + 72, -4);
          c.stroke();
        }
      });
      const mat = new THREE.MeshBasicMaterial({ map: righe, transparent: true, opacity: campitura, depthWrite: false });
      const bordo = new Fusione();
      for (const c of s.zona) {
        const p = this.posto(c);
        const q = new THREE.Mesh(CELLA, mat);
        q.position.set(p.x, 0.012, p.z);
        g.add(q);
        VETTORI.forEach((v, d) => {
          if (dentro.has(`${c.x + v.x},${c.y + v.y}`)) return;
          const lungo = 1 / trattini;
          for (let i = 0; i < trattini; i++) {
            const o = -0.5 + (i + 0.5) * lungo;
            const t = new THREE.BoxGeometry(d % 2 ? 0.05 : lungo * pieno, 0.012, d % 2 ? lungo * pieno : 0.05);
            bordo.metti(t, bordoColore, p.x + v.x * 0.475 + (d % 2 ? 0 : o), 0.022, p.z - v.y * 0.475 + (d % 2 ? o : 0));
          }
        });
      }
      const b = new THREE.Mesh(bordo.geometria(), new THREE.MeshBasicMaterial({ vertexColors: true }));
      g.add(b);
      this.mondo.add(g);
      return g;
    };
    const corpo = creaSommergibile();
    const p = this.posto(s);
    corpo.position.copy(p);
    this.mondo.add(riflesso(corpo));
    const targa = creaTarga(texturaTarga('sonar', MAGENTA));
    targa.position.set(p.x - 0.3, 0.68, p.z);
    this.mondo.add(targa);
    this.sub = { id: s.id, corpo, targa, cella: s, attiva: disegna(MAGENTA, '#ffffff', 4, 0.62, 0.8), spenta: disegna(SPENTO, '#bfe6e4', 9, 0.3, 0.2) };
  }

  /** Linee di puntini fra una boa e ciò che comanda. */
  private collegamenti(m: Mappa): void {
    const f = new Fusione();
    const linea = (a: Cella, b: Cella, colore: string): void => {
      const p = this.posto(a);
      const q = this.posto(b);
      const l = p.distanceTo(q);
      for (let s = 0.4; s < l - 0.32; s += 0.2) {
        const k = p.clone().lerp(q, s / l);
        f.metti(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 10), '#ffffff', k.x, 0.016, k.z).metti(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 10), colore, k.x, 0.021, k.z);
      }
    };
    for (const b of m.boe) {
      const e = b.effetto;
      if (e?.tipo === 'chiave') linea(b, m.barriere.find((x) => x.id === e.barriera)!, '#8a5f00');
      if (e?.tipo === 'inversione') for (const id of e.correnti) linea(b, m.correnti.find((x) => x.id === id)!, TINTE.viola);
    }
    if (f.vuota) return;
    // Sempre in vista: un collegamento può passare sopra un'isola.
    const mesh = new THREE.Mesh(f.geometria(), new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }));
    mesh.renderOrder = 5;
    this.mondo.add(mesh);
  }

  private oggetti(m: Mappa): void {
    for (const b of m.boe) {
      const gruppo = new THREE.Group();
      const corpo = creaBoa(b.colore);
      const anello = b.tappa ? creaAnello('#f26a1b') : null;
      const anelloFatto = b.tappa ? creaAnello(VERDE_PORTO) : null;
      const spunta = creaTarga(texturaTarga('spunta', VERDE_PORTO), 0.36);
      spunta.position.set(0.24, 0.62, 0);
      const segno = b.effetto && ({ chiave: 'chiave', scudo: 'scudo', allarme: 'sirena', inversione: 'inversione' } as const)[b.effetto.tipo];
      const fondo = b.effetto && { chiave: '#8a5f00', scudo: '#1d6b35', allarme: '#a3221a', inversione: '#5b2c98' }[b.effetto.tipo];
      const targa = segno ? creaTarga(texturaTarga(segno, fondo!), 0.44) : null;
      targa?.position.set(b.tappa ? -0.18 : 0, 0.92, 0);
      gruppo.add(riflesso(corpo), spunta, creaPenombra(b.tappa ? 1.05 : 0.8, b.tappa ? 1.05 : 0.8, 0.6));
      if (anello && anelloFatto) gruppo.add(riflesso(anello), riflesso(anelloFatto));
      if (targa) gruppo.add(targa);
      gruppo.position.copy(this.posto(b));
      this.mondo.add(gruppo);
      this.boe.push({ boa: b, gruppo, corpo, anello, anelloFatto, spunta, targa, lato: 0 });
    }
    const isola = (x: number, y: number): boolean => m.isole.some((i) => i.x === x && i.y === y);
    for (const b of m.barriere) {
      const { gruppo, ante } = creaChiusa();
      gruppo.position.copy(this.posto(b));
      // Le ante chiudono il varco fra le due isole vicine.
      if (isola(b.x, b.y + 1) || isola(b.x, b.y - 1)) gruppo.rotation.y = Math.PI / 2;
      const targa = creaTarga(texturaTarga('chiave', '#8a5f00'), 0.44);
      targa.position.copy(this.posto(b, 0.86)).x += 0.36;
      this.mondo.add(riflesso(gruppo), targa);
      this.chiuse.push({ id: b.id, ante, targa, apertura: 0 });
    }
    for (const c of m.correnti) {
      const perno = new THREE.Group();
      perno.position.copy(this.posto(c, 0.03));
      const freccia = freccePiatte();
      perno.add(freccia);
      this.mondo.add(perno);
      this.correnti.push({ id: c.id, perno, freccia, angolo: (-c.verso * Math.PI) / 2 });
    }
    // Il pontile sta dal lato da cui non si può arrivare: bordo, isola o zona sorvegliata.
    const zona = new Set(m.sommergibili.flatMap((s) => s.zona.map(chiave)));
    const chiuso = (d: Direzione): boolean => {
      const x = m.molo.x + VETTORI[d]!.x;
      const y = m.molo.y + VETTORI[d]!.y;
      return x < 0 || y < 0 || x >= m.larghezza || y >= m.altezza || isola(x, y) || zona.has(`${x},${y}`);
    };
    const lato = ([0, 1, 3, 2] as const).find(chiuso) ?? 0;
    const g = new THREE.Group();
    g.position.copy(this.posto(m.molo));
    g.rotation.y = (-lato * Math.PI) / 2;
    const pontile = creaPontile();
    pontile.position.z = MOLO_Z;
    const sotto = creaPenombra(1.25, 0.62, 0.75);
    sotto.position.z = MOLO_Z + 0.03;
    g.add(riflesso(pontile), sotto);
    this.mondo.add(g);
    const asta = new THREE.Vector3(ASTA.x, 0, MOLO_Z).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(g.position);
    const rossa = creaBandiera('#cf3a2e');
    const verde = creaBandiera('#16924a');
    for (const b of [rossa, verde]) b.position.copy(asta);
    const targa = creaTarga(texturaTarga('lucchetto', '#33414d'), 0.46);
    this.mondo.add(riflesso(rossa), riflesso(verde), targa);
    targa.position.copy(this.posto(m.molo, 0.55)).x += 0.24;
    this.porto = { targa, rossa, verde, alzata: 0, aperto: false };
  }

  /* -------------------------------------------------------------- stato */

  griglia(visibile: boolean): void {
    this.grigliaVoluta = visibile ? 1 : 0;
    this.rifai = RIFINITURA;
  }

  /** Mostra uno stato fermo della traccia. */
  mostra(q: Quadro): void {
    this.quadro = q;
    this.moto = null;
    this.rifai = RIFINITURA;
    this.disegnaScia(q.scia);
    const e = q.evento?.esito;
    this.critica.visible = e !== undefined && !['arrivo', 'attacco', 'bordo'].includes(e.tipo);
    if (e) {
      // Se la barca è ferma nella cella il segno si sposta di lato e non la copre.
      const qui = this.posto(q.stato);
      const ferma = stessaCella(e.cella, q.stato);
      this.critica.position.copy(ferma ? qui : this.posto(e.cella)).setY(0.05);
      if (ferma) this.critica.position.add(new THREE.Vector3(0.36, 0.1, -0.4));
      this.critica.scale.setScalar(ferma ? 0.6 : 1);
    }
  }

  /** Mostra l'evento in corso alla frazione `t`, da 0 a 1. */
  anima(evento: Evento, prima: Stato, t: number): void {
    this.moto = { evento, prima, t };
    this.rifai = RIFINITURA;
    this.critica.visible = false;
  }

  /** Dopo un cambio brusco (inizio, salto, altra mappa) gli oggetti raggiungono subito il loro stato. */
  senzaTransizioni(): void {
    this.subito = true;
    this.specchiato = -Infinity;
    this.rifai = RIFINITURA;
  }

  private disegnaScia(celle: readonly Cella[]): void {
    this.scia.clear();
    for (let i = 1; i < celle.length; i++) this.scia.add(this.tratto(this.posto(celle[i - 1]!), this.posto(celle[i]!), i));
  }

  private tratto(a: THREE.Vector3, b: THREE.Vector3, i = 0): THREE.Mesh {
    // Quattro trattini per cella: durante il movimento compaiono uno alla volta.
    const m = new THREE.Mesh(TRATTINI[Math.min(4, Math.round(a.distanceTo(b) * 4))], SCIA);
    // Ogni tratto sta un filo sotto il precedente e scrive la profondità: gli incroci non diventano più chiari.
    m.position.copy(a).setY(0.038 - (i % 120) * 0.0001);
    m.renderOrder = 6 + i * 0.05;
    m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    return m;
  }

  /* ---------------------------------------------------------- fotogramma */

  /** `intervallo`: millisecondi previsti fra un fotogramma e l'altro. */
  disegna(adesso: number, intervallo: number): void {
    if (!this.mappa || !this.quadro) return;
    // Con «riduci movimento» il mare è fermo: finché non cambia niente l'immagine resta quella.
    if (this.calmo.matches && !this.rifai) return;
    const dt = Math.min(0.1, (adesso - this.ultimo) / 1000);
    this.ultimo = adesso;
    const tempo = this.calmo.matches ? 0 : adesso / 1000;
    const u = this.acqua!.material.uniforms;
    u.tempo!.value = tempo;
    const passo = this.subito || this.calmo.matches ? 1 : 1 - Math.exp(-dt * 7);
    u.griglia!.value = lerp(u.griglia!.value, this.cartolina ? 0 : this.grigliaVoluta, passo);

    // Le conseguenze dell'ingresso si vedono nello stesso passo, quando la barca è quasi arrivata.
    const { moto, quadro } = this;
    const s = moto ? (moto.t > 0.72 ? moto.evento.stato : moto.prima) : quadro.stato;
    this.oggettiSecondo(s, tempo, passo);
    this.muoviPattuglia(tempo);
    this.vita!.muovi(tempo);
    this.muoviBarca(tempo);
    this.subito = false;
    this.sorveglia(adesso, intervallo);
    const { position: qui, rotation: giro } = this.barca;
    // Mezza barca di raggio: un giro sposta la prua di mezza casella per radiante.
    const scarto = Math.hypot(qui.x - this.riflessa.x, qui.z - this.riflessa.z) + Math.abs(giro.y - this.riflessa.y) / 2;
    // L'ultimo fotogramma di un cambiamento rifà sempre i riflessi: con «riduci movimento» è quello che resta.
    if (this.qualita > 0 && (adesso - this.specchiato >= RIFLESSO.ogni || scarto > RIFLESSO.scarto || this.rifai === 1)) {
      this.specchiato = adesso;
      this.riflessa.set(qui.x, giro.y, qui.z);
      this.specchio.disegna(this.renderer, this.scena, this.camera);
    }
    if (this.rifai) this.rifai--;
    // Le ombre si calcolano una volta e restano finché non si sposta qualcosa che le fa. Dopo lo specchio, che vede solo una parte della scena.
    const pose = [this.porto.alzata, ...this.chiuse.map((c) => c.apertura), ...this.boe.map((b) => b.lato)];
    if (!this.ombre || pose.some((p, i) => Math.abs(p - this.ombre![i]!) > 0.01)) {
      this.ombre = pose;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.render(this.scena, this.camera);
  }

  private muoviPattuglia(tempo: number): void {
    const giro = 4 * (this.mappa!.larghezza / 2 + this.mappa!.altezza / 2 + 2.85);
    this.pattuglia.forEach((g, i) => {
      const s = tempo * 0.24 + giro * (0.12 + i * 0.5);
      const qui = this.rottaAlLargo(s);
      const avanti = this.rottaAlLargo(s + 0.15).sub(qui);
      g.position.copy(qui);
      g.rotation.y = Math.atan2(-avanti.z, avanti.x);
      g.children[0]!.position.y = -0.12 + Math.sin(tempo * 0.7 + i * 2) * 0.03;
      g.visible = !this.predone.visible;
    });
  }

  /** Se il dispositivo non regge, toglie prima i riflessi e poi un poco di nitidezza. Non torna indietro: niente sbalzi. */
  private prima = 0;
  private sorveglia(adesso: number, intervallo: number): void {
    const d = adesso - this.prima;
    this.prima = adesso;
    // Oltre il quarto di secondo la pagina era ferma o nascosta: non dice niente sulla velocità.
    if (this.qualita === 0 || d > 250) return;
    this.lenti = d > intervallo * 1.3 + 4 ? this.lenti + 1 : Math.max(0, this.lenti - 0.5);
    if (this.lenti < 45) return;
    this.lenti = 0;
    this.qualita--;
    if (this.qualita === 0) this.acqua!.material.uniforms.riflessi!.value = 0;
    this.ridimensiona();
  }

  private oggettiSecondo(s: Stato, tempo: number, passo: number): void {
    const m = this.mappa!;
    for (const v of this.boe) {
      const sopra = s.x === v.boa.x && s.y === v.boa.y;
      v.lato = lerp(v.lato, sopra ? 1 : 0, passo);
      const p = this.posto(v.boa);
      const fase = v.boa.x * 1.7 + v.boa.y * 2.3;
      v.gruppo.position.set(p.x + v.lato * 0.31, Math.sin(tempo * 1.6 + fase) * 0.018, p.z - v.lato * 0.29);
      v.gruppo.scale.setScalar(1 - v.lato * 0.38);
      v.gruppo.rotation.z = Math.sin(tempo * 1.3 + fase) * 0.05;
      const fatta = s.tappe.includes(v.boa.id);
      if (v.anello && v.anelloFatto) {
        v.anello.visible = !fatta;
        v.anelloFatto.visible = fatta;
      }
      v.spunta.visible = fatta;
      if (v.targa) v.targa.material.opacity = s.usate.includes(v.boa.id) ? 0.4 : 1;
    }
    for (const c of this.chiuse) {
      const aperta = s.barriereAperte.includes(c.id);
      c.apertura = lerp(c.apertura, aperta ? 1 : 0, passo * 0.7 + (this.subito ? 0.3 : 0));
      c.ante[0].rotation.y = c.apertura * 1.45;
      c.ante[1].rotation.y = -c.apertura * 1.45;
      c.targa.material.map = aperta ? texturaTarga('spunta', VERDE_PORTO) : texturaTarga('chiave', '#8a5f00');
    }
    for (const c of this.correnti) {
      const def = m.correnti.find((x) => x.id === c.id)!;
      const meta = (-versoCorrente(def, s) * Math.PI) / 2;
      const delta = Math.atan2(Math.sin(meta - c.angolo), Math.cos(meta - c.angolo));
      c.angolo += delta * passo;
      c.perno.rotation.y = c.angolo;
      c.freccia.position.z = -((tempo * 0.35) % 0.3) + 0.12;
    }
    if (this.sub) {
      const passi = s.scudi[this.sub.id] ?? 0;
      this.sub.attiva.visible = passi === 0;
      this.sub.spenta.visible = passi > 0;
      this.sub.targa.material.map = passi > 0 ? texturaTarga('sonarSpento', SPENTO, '#ffffff', passi) : texturaTarga('sonar', MAGENTA);
      this.sub.corpo.position.y = Math.sin(tempo * 0.9) * 0.015;
    }
    const p = this.porto;
    p.alzata = lerp(p.alzata, s.portoAperto ? 1 : 0, passo);
    p.verde.visible = p.alzata > 0.02;
    p.rossa.visible = p.alzata < 0.6;
    p.verde.position.y = 0.3 + p.alzata * (ASTA.alta - 0.52);
    p.rossa.position.y = 0.46 - p.alzata * 0.3;
    p.targa.material.map = s.portoAperto ? texturaTarga('spunta', VERDE_PORTO) : texturaTarga('lucchetto', '#33414d');
    p.targa.visible = !this.cartolina;
    // Con la barca attraccata la targhetta si alza e non la copre.
    p.targa.position.y = lerp(p.targa.position.y, stessaCella(s, m.molo) ? 0.95 : 0.55, passo);
  }

  private muoviBarca(tempo: number): void {
    const { moto, quadro } = this;
    const b = this.barca;
    const riposo = Math.sin(tempo * 1.5) * 0.012;
    let imbarca = Math.sin(tempo * 1.1) * 0.025;
    let affonda = 0;
    let corsa = 0;
    this.siluro.visible = false;
    this.predone.visible = false;
    for (const o of this.bolle.children) o.visible = false;
    for (const o of this.spruzzi.children) o.visible = false;

    const s = moto ? moto.prima : quadro!.stato;
    let yaw = (-s.prua * Math.PI) / 2;
    const qui = this.posto(s);
    if (moto) {
      const { evento, t } = moto;
      const esito = evento.esito;
      if (evento.azione === 'gira') {
        const verso = evento.dopo.prua === ruota(evento.prima.prua, 1) ? -1 : 1;
        yaw += (verso * dolce(t) * Math.PI) / 2;
        imbarca += verso * Math.sin(t * Math.PI) * 0.16;
      } else if (['avanza', 'cerca', 'spinta'].includes(evento.azione)) {
        const la = this.posto(esito?.cella ?? evento.dopo);
        if (esito?.tipo === 'attacco') {
          this.attacco(esito, qui, la, t);
          b.position.copy(this.puntoColpito(qui, la)).lerp(qui, 1 - dolce(fase(t, 0, 0.26)));
          affonda = dolce(fase(t, 0.62, 1));
          corsa = t < 0.26 ? 1 : 0;
        } else if (esito?.tipo === 'bordo') {
          // Fuori dalla mappa: la barca prende il largo, un sommergibile emerge e la affonda.
          const { colpita, tana } = this.agguato(qui, la);
          b.position.copy(qui).lerp(colpita, dolce(fase(t, 0, 0.27)));
          this.emergi(tana, colpita, dolce(fase(t, 0.03, 0.24)));
          this.colpo(tana.clone().lerp(colpita, 0.3), colpita, t);
          affonda = dolce(fase(t, 0.62, 1));
          corsa = t < 0.27 ? 1 : 0;
        } else if (esito && ['ostacolo', 'barriera'].includes(esito.tipo)) {
          // Arriva al contatto, sobbalza e torna al centro della cella: il passaggio non è avvenuto.
          const k = t < 0.45 ? dolce(t / 0.45) * 0.2 : 0.2 * (1 - dolce((t - 0.45) / 0.55));
          b.position.copy(qui).lerp(la, k);
          imbarca += t > 0.4 ? Math.sin((t - 0.4) * 22) * 0.13 * (1 - t) : 0;
          corsa = t < 0.45 ? 1 : 0;
        } else {
          b.position.copy(qui).lerp(la, evento.azione === 'cerca' ? t : dolce(t));
          corsa = Math.sin(Math.PI * Math.min(1, t + 0.15));
          this.scia.add(this.tracciaViva(qui, b.position));
        }
      } else b.position.copy(qui);
    } else {
      const e = quadro!.evento;
      if (e?.esito?.tipo === 'attacco') {
        b.position.copy(this.puntoColpito(this.posto(e.prima), qui));
        affonda = 1;
      } else if (e?.esito?.tipo === 'bordo') {
        const { colpita, tana } = this.agguato(qui, this.posto(e.esito.cella));
        b.position.copy(colpita);
        this.emergi(tana, colpita, 1);
        affonda = 1;
      } else b.position.copy(qui);
    }
    b.position.y = 0.02 + riposo * (1 - affonda) - affonda * 0.17;
    b.rotation.set(0, yaw, 0);
    this.scafo.rotation.set(affonda * 0.42, 0, imbarca * (1 - affonda) + affonda * 0.5);
    this.freccia.visible = !moto && quadro!.inPartenza;
    this.freccia.position.set(0, 0.03, -0.8 - Math.abs(Math.sin(tempo * 2)) * 0.07);
    this.ondaPoppa.visible = affonda < 0.5;
    this.ondaPoppa.scale.set(1, 1, 0.45 + corsa * 0.75);
    (this.ondaPoppa.material as THREE.MeshBasicMaterial).opacity = 0.35 + corsa * 0.5;
  }

  /** Dove cade sul canvas, in pixel, il punto appena sopra la barca. */
  sopraBarca(): { x: number; y: number } {
    const p = this.barca.position.clone().setY(0.62).project(this.camera);
    const { w, h } = this.riquadro!;
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
  }

  private vivo: THREE.Mesh | null = null;
  private tracciaViva(a: THREE.Vector3, b: THREE.Vector3): THREE.Mesh {
    if (this.vivo) this.scia.remove(this.vivo);
    return (this.vivo = this.tratto(a.clone().setY(0), b.clone().setY(0), this.quadro!.scia.length));
  }

  /** Se il sommergibile è nella stessa cella la barca si ferma sul bordo: si vede da dove arriva il colpo. */
  private puntoColpito(da: THREE.Vector3, a: THREE.Vector3): THREE.Vector3 {
    const stessa = this.sub && stessaCella(this.sub.cella, this.cellaDi(a));
    return da.clone().lerp(a, stessa ? 0.06 : 0.92);
  }

  /** Dove finisce chi esce dalla mappa, e da dove arriva il colpo: di fianco, verso il centro del lato, sempre in vista. */
  private agguato(da: THREE.Vector3, fuori: THREE.Vector3): { colpita: THREE.Vector3; tana: THREE.Vector3 } {
    const verso = fuori.clone().sub(da).setY(0).normalize();
    const fianco = Math.abs(verso.x) > 0.5 ? new THREE.Vector3(0, 0, da.z > 0.1 ? -1 : 1) : new THREE.Vector3(da.x > 0.1 ? -1 : 1, 0, 0);
    return { colpita: da.clone().addScaledVector(verso, 0.8), tana: da.clone().addScaledVector(verso, 0.88).addScaledVector(fianco, 1.45) };
  }

  private emergi(tana: THREE.Vector3, bersaglio: THREE.Vector3, quanto: number): void {
    const p = this.predone;
    p.visible = quanto > 0;
    p.position.copy(tana).setY(lerp(-0.5, 0.01, quanto));
    p.rotation.set(0, Math.atan2(tana.z - bersaglio.z, bersaglio.x - tana.x), (1 - quanto) * 0.35);
  }

  /** Direzione laterale rispetto al colpo, dal lato dove c'è mare. */
  private latoLibero(verso: THREE.Vector3, sub: THREE.Vector3): THREE.Vector3 {
    const lato = Math.abs(verso.x) > Math.abs(verso.z) ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const c = this.cellaDi(sub.clone().add(lato));
    const m = this.mappa!;
    const mare = c.x >= 0 && c.y >= 0 && c.x < m.larghezza && c.y < m.altezza && !m.isole.some((i) => stessaCella(i, c));
    return mare ? lato : lato.negate();
  }

  private cellaDi(p: THREE.Vector3): Cella {
    const m = this.mappa!;
    return { x: Math.round(p.x + (m.larghezza - 1) / 2), y: Math.round(-p.z + (m.altezza - 1) / 2) };
  }

  private attacco(esito: Esito, da: THREE.Vector3, a: THREE.Vector3, t: number): void {
    const sub = this.posto(this.sub?.cella ?? esito.cella);
    const colpita = this.puntoColpito(da, a);
    const verso = colpita.clone().sub(sub);
    const l = Math.max(0.01, verso.length());
    const stessa = this.sub !== null && stessaCella(this.sub.cella, esito.cella);
    // Da vicino un colpo diritto resterebbe nascosto fra i due scafi: il siluro esce di lato e curva verso il fianco.
    const fianco = stessa ? this.latoLibero(verso, sub) : new THREE.Vector3();
    const bocca = stessa ? sub.clone().addScaledVector(fianco, 0.2) : sub.clone().add(verso.clone().multiplyScalar(Math.min(0.3, l * 0.4) / l));
    this.colpo(bocca, colpita, t, fianco);
  }

  /** Lancio, scia, spruzzo: funzione della sola frazione `t`, quindi reversibile. */
  private colpo(bocca: THREE.Vector3, colpita: THREE.Vector3, t: number, fianco = new THREE.Vector3()): void {
    const bersaglio = colpita.clone().addScaledVector(fianco, 0.14);
    const gomito = bocca.clone().lerp(bersaglio, 0.5).addScaledVector(fianco, 1.15);
    const lungo = (q: number): THREE.Vector3 => bocca.clone().lerp(gomito, q).lerp(gomito.clone().lerp(bersaglio, q), q);
    const k = fase(t, 0.24, 0.58);
    if (k > 0 && k < 1) {
      this.siluro.visible = true;
      const avanti = lungo(Math.min(1, k + 0.02)).sub(lungo(Math.max(0, k - 0.02)));
      this.siluro.position.copy(lungo(k)).setY(0.09);
      this.siluro.rotation.y = Math.atan2(-avanti.x, -avanti.z);
    }
    this.bolle.children.forEach((o, i) => {
      const q = (i + 1) / this.bolle.children.length;
      o.visible = k > q && t < 0.85;
      o.position.copy(lungo(q)).setY(0.05);
      o.scale.setScalar(0.5 + 0.5 * caso(i, 3) + (k - q) * 0.7);
    });
    const z = fase(t, 0.57, 0.92);
    if (z > 0 && z < 1) {
      this.spruzzi.children.forEach((o, i) => {
        const ang = caso(i, 1) * 6.283;
        const v = 0.25 + caso(i, 2) * 0.4;
        o.visible = true;
        o.position.set(colpita.x + Math.cos(ang) * v * z, 0.05 + (1.5 + caso(i, 4)) * z * (1 - z) * 1.1, colpita.z + Math.sin(ang) * v * z);
        o.scale.setScalar((1 - z) * (0.6 + caso(i, 5)));
      });
    }
  }

  /* -------------------------------------------------------- inquadratura */

  /** Il mare riempie il canvas; la mappa intera, galleggianti compresi, sta nel riquadro libero dai pannelli. */
  inquadra(w: number, h: number, libero: Riquadro): void {
    this.riquadro = { w, h, libero };
    this.ridimensiona();
  }

  private densita(w: number, h: number): number {
    const massima = Math.min(devicePixelRatio, this.qualita === 2 ? NITIDEZZA : 1.2);
    return Math.min(massima, Math.max(1.2, Math.sqrt(PIXEL / (w * h))));
  }

  private ridimensiona(): void {
    const m = this.mappa;
    if (!m || !this.riquadro) return;
    const { w, h, libero } = this.riquadro;
    if (!w || !h || !libero.w || !libero.h) return;
    this.rifai = RIFINITURA;
    const densita = this.densita(w, h);
    this.renderer.setPixelRatio(densita);
    this.renderer.setSize(w, h, false);
    const scala = Math.max(RIFLESSO.scala, RIFLESSO.minimo / Math.max(w, h));
    this.specchio.misura(w * scala, h * scala);
    this.specchiato = -Infinity;

    // Prospettiva da teleobiettivo: profondità evidente, ma le caselle lontane restano grandi.
    const focale = this.cartolina ? 1.05 * Math.max(libero.w, libero.h) : 2 * Math.max(libero.w, libero.h);
    const elevazione = this.cartolina ? RADENTE : m.isole.length > CANALI ? ALTA : BASSA;
    const [seno, coseno] = [Math.sin(elevazione), Math.cos(elevazione)];
    const [l, a] = [m.larghezza / 2, m.altezza / 2];
    // Devono stare nel riquadro gli angoli della mappa con la loro fascia e ciò che si alza dalla prima e dall'ultima fila.
    const punti = [-1, 1].flatMap((x) => [
      [x * (l + FASCIA), 0, a + FASCIA], [x * (l + FASCIA), 0, -a - FASCIA], [x * (l - 0.1), 1.1, -a + 0.4],
    ] as const);
    const misura = (d: number): { sx: number; dx: number; su: number; giu: number } => {
      const r = { sx: Infinity, dx: -Infinity, su: -Infinity, giu: Infinity };
      for (const [x, y, z] of punti) {
        const k = focale / (d - y * seno - z * coseno);
        r.sx = Math.min(r.sx, x * k);
        r.dx = Math.max(r.dx, x * k);
        const v = (y * coseno - z * seno) * k;
        r.su = Math.max(r.su, v);
        r.giu = Math.min(r.giu, v);
      }
      return r;
    };
    let vicino = (a + FASCIA) * coseno + 1;
    let lontano = 400;
    for (let i = 0; i < 40; i++) {
      const d = (vicino + lontano) / 2;
      const r = misura(d);
      if (r.dx - r.sx > libero.w || r.su - r.giu > libero.h) vicino = d;
      else lontano = d;
    }
    const r = misura(lontano);
    // Il punto principale cade nel riquadro libero, non al centro dello schermo: la mappa resta dritta accanto al pannello.
    const px = libero.x + (libero.w - r.dx - r.sx) / 2;
    // La cartolina poggia sul fondo e lascia il resto al cielo.
    const py = this.cartolina ? libero.y + libero.h + r.giu : libero.y + (libero.h + r.su + r.giu) / 2;
    const c = this.camera;
    c.near = lontano * (this.cartolina ? 0.08 : 0.25);
    c.far = this.cartolina ? 400 : lontano * 5;
    const n = c.near / focale;
    c.projectionMatrix.makePerspective(-px * n, (w - px) * n, py * n, -(h - py) * n, c.near, c.far, c.coordinateSystem);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.posa = { elevazione, distanza: lontano };
    const nebbia = this.scena.fog as THREE.Fog;
    nebbia.near = this.cartolina ? lontano + 14 : lontano + a + 2.5;
    nebbia.far = this.cartolina ? 120 : lontano * 1.9 + a + 8;
    const u = this.acqua!.material.uniforms;
    u.schermo!.value.set(Math.floor(w * densita), Math.floor(h * densita));
    u.foschia!.value.set(nebbia.near, nebbia.far);
    this.punta();
  }

  private punta(): void {
    const { elevazione, distanza } = this.posa;
    this.camera.position.set(0, Math.sin(elevazione), Math.cos(elevazione)).multiplyScalar(distanza);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }
}

/** Fa specchiare un oggetto nel mare. */
function riflesso<T extends THREE.Object3D>(o: T): T {
  o.traverse((x) => { if (!(x instanceof THREE.Sprite)) x.layers.enable(RIFLESSI); });
  return o;
}

/** Per ciò che si muove di continuo: la sua ombra obbligherebbe a ricalcolare quelle di tutta la mappa. */
function senzaOmbra<T extends THREE.Object3D>(o: T): T {
  o.traverse((x) => { x.castShadow = false; });
  return o;
}

/* --------------------------------------------------- geometrie condivise */

const CELLA = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const DISCO = new THREE.CircleGeometry(0.045, 12).rotateX(-Math.PI / 2);
const GOCCIA = new THREE.SphereGeometry(0.07, 10, 8);
const TRATTINI = [0, 1, 2, 3, 4].map((n) => {
  const f = new Fusione();
  for (let i = 0; i < Math.max(1, n); i++) f.metti(new THREE.PlaneGeometry(n ? 0.085 : 0.0001, 0.155).rotateX(-Math.PI / 2), '#ffffff', 0, 0, 0.125 + i * 0.25);
  return f.geometria();
});
/** I due baffi di schiuma dietro un periscopio. */
const BAFFI = ((): THREE.BufferGeometry => {
  const f = new Fusione();
  for (const v of [1, -1]) {
    const s = new THREE.Shape([new THREE.Vector2(0.1, 0), new THREE.Vector2(-0.34, 0.13 * v), new THREE.Vector2(-0.3, 0.085 * v)]);
    f.metti(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), '#ffffff', 0, 0, 0);
  }
  return f.geometria();
})();
const CONDIVISE = new Set<THREE.BufferGeometry>([CELLA, DISCO, GOCCIA, BAFFI, ...TRATTINI, ...GEOMETRIE_FISSE, ...GEOMETRIE_VITA]);
const SCHIUMA = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
const SCHIUMA_PIANA = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
const SCIA = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 });

function frecciaPiatta(colore: string, bordo: string): THREE.Mesh {
  const forma = (k: number): THREE.ShapeGeometry => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.17 * k);
    s.lineTo(0.17 * k, -0.03 * k);
    s.lineTo(0.065 * k, -0.03 * k);
    s.lineTo(0.065 * k, -0.15 * k);
    s.lineTo(-0.065 * k, -0.15 * k);
    s.lineTo(-0.065 * k, -0.03 * k);
    s.lineTo(-0.17 * k, -0.03 * k);
    return new THREE.ShapeGeometry(s);
  };
  const f = new Fusione();
  f.metti(forma(1.3).rotateX(-Math.PI / 2), bordo, 0, 0, 0.004).metti(forma(0.95).rotateX(-Math.PI / 2), colore, 0, 0.006, 0);
  return new THREE.Mesh(f.geometria(), new THREE.MeshBasicMaterial({ vertexColors: true }));
}

/** Tre punte che scorrono nel verso della corrente. */
function freccePiatte(): THREE.Mesh {
  const f = new Fusione();
  const punta = (k: number): THREE.ShapeGeometry => {
    const s = new THREE.Shape();
    const g = 0.055 * k;
    s.moveTo(0, 0.12 + g);
    s.lineTo(0.3 + g, -0.12);
    s.lineTo(0.3 + g, -0.12 - 2 * g);
    s.lineTo(0, 0.12 - g);
    s.lineTo(-0.3 - g, -0.12 - 2 * g);
    s.lineTo(-0.3 - g, -0.12);
    return new THREE.ShapeGeometry(s);
  };
  for (const z of [-0.2, 0.1]) {
    f.metti(punta(1.7).rotateX(-Math.PI / 2), '#0d4a6b', 0, 0, z).metti(punta(0.95).rotateX(-Math.PI / 2), '#ffffff', 0, 0.006, z - 0.002);
  }
  return new THREE.Mesh(f.geometria(), new THREE.MeshBasicMaterial({ vertexColors: true }));
}

function scafoDiSchiuma(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.1, 0);
  s.lineTo(0.1, 0);
  s.quadraticCurveTo(0.2, -0.22, 0.24, -0.42);
  s.quadraticCurveTo(0.1, -0.3, 0, -0.3);
  s.quadraticCurveTo(-0.1, -0.3, -0.24, -0.42);
  s.quadraticCurveTo(-0.2, -0.22, -0.1, 0);
  return new THREE.ShapeGeometry(s, 8).rotateX(-Math.PI / 2).translate(0, 0, 0.3);
}

function segnoCritico(): THREE.Group {
  const g = new THREE.Group();
  const f = new Fusione();
  for (const r of [0.785, -0.785]) f.metti(new THREE.BoxGeometry(0.66, 0.02, 0.17), '#ffffff', 0, 0, 0, [0, r, 0]);
  for (const r of [0.785, -0.785]) f.metti(new THREE.BoxGeometry(0.58, 0.024, 0.09), '#d5362c', 0, 0.006, 0, [0, r, 0]);
  const m = new THREE.Mesh(f.geometria(), new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false }));
  m.renderOrder = 15;
  g.add(m);
  g.visible = false;
  return g;
}
