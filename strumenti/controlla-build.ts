import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PARTI } from '../src/audio/suono.ts';

/**
 * Ultimo passo di `npm run build`. Ferma la distribuzione se contiene materiale di collaudo
 * o percorsi che funzionerebbero solo alla radice del sito.
 */
interface Riservata { riferimento: string; alternative: readonly string[]; impara: string; prova: string; errore: { programma: string; perche: string } }
// Le soluzioni non sono nel repository pubblico: dove mancano, il controllo su di esse si salta e lo si dice.
const schede = resolve(import.meta.dirname, '../collaudo/schede.ts');
const SCHEDE = existsSync(schede) ? (await import(pathToFileURL(schede).href) as { SCHEDE: readonly Riservata[] }).SCHEDE : [];
const radice = resolve(import.meta.dirname, '../dist');
const elenca = (d: string): string[] => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? elenca(p) : [p];
});
const file = elenca(radice);
const problemi: string[] = [];

const vietati = new Set(SCHEDE.flatMap((s) => [
  // I programmi molto corti, come «A3», comparirebbero per caso nel codice compresso.
  ...[s.riferimento, ...s.alternative, s.errore.programma].filter((p) => p.length >= 6), s.impara, s.prova, s.errore.perche,
]));
for (const f of file.filter((x) => /\.(js|css|html|txt|svg)$/.test(x))) {
  const testo = readFileSync(f, 'utf8');
  for (const v of vietati) if (testo.includes(v)) problemi.push(`${relative(radice, f)} contiene materiale di collaudo: «${v}»`);
  if (/\.(css|html)$/.test(f) && /(?:src|href)="\/(?!\/)|url\(["']?\/(?!\/)/.test(testo)) problemi.push(`${relative(radice, f)} usa un percorso assoluto`);
  if (testo.includes('sourceMappingURL')) problemi.push(`${relative(radice, f)} rimanda ai sorgenti`);
}
for (const f of file) if (/SCHEDE|\.map$|\.ts$/.test(f)) problemi.push(`${relative(radice, f)} non va distribuito`);

const musica = Array.from({ length: PARTI }, (_, i) => [`tema-${i + 1}`, `ritmo-${i + 1}`]).flat();
const effetti = [...musica, 'motore', 'incastro', 'boa', 'errore', 'porto', 'sonar', 'scudo', 'allarme', 'chiusa', 'corrente', 'siluro', 'spruzzo', 'vittoria'];
for (const f of ['index.html', 'licenze.txt', 'gpl-3.0.txt', 'icona.svg', ...effetti.map((n) => `audio/${n}.mp3`)]) if (!existsSync(join(radice, f))) problemi.push(`Manca ${f}`);

if (problemi.length) {
  console.error(problemi.join('\n'));
  process.exit(1);
}
const peso = file.reduce((n, f) => n + statSync(f).size, 0);
console.log(`Build controllata: ${file.length} file, ${(peso / 1e6).toFixed(1)} MB, ${SCHEDE.length ? 'nessuna soluzione' : 'soluzioni non controllate (manca collaudo/)'}, percorsi relativi.`);
