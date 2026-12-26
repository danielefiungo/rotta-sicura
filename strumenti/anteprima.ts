import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

/**
 * Serve la cartella dist come farebbe GitHub Pages, sotto un percorso di progetto.
 *   node strumenti/anteprima.ts [percorso] [porta]
 * Esempi: /rotta-sicura/ (predefinito) oppure / per provare la radice.
 */
const TIPI: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
};
const radice = resolve(import.meta.dirname, '../dist');
const base = `/${(process.argv[2] ?? 'rotta-sicura').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const porta = Number(process.argv[3] ?? 4173);

if (!existsSync(join(radice, 'index.html'))) {
  console.error('Manca la build. Esegui prima: npm run build');
  process.exit(1);
}

createServer((req, res) => {
  const percorso = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  if (`${percorso}/` === base) {
    res.writeHead(301, { location: base }).end();
    return;
  }
  const file = join(radice, normalize(`/${percorso.slice(base.length)}`));
  const vero = percorso.endsWith('/') ? join(file, 'index.html') : file;
  if (!percorso.startsWith(base) || !vero.startsWith(radice) || !existsSync(vero) || !statSync(vero).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Non trovato');
    return;
  }
  res.writeHead(200, { 'content-type': TIPI[extname(vero)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(vero).pipe(res);
}).listen(porta, '127.0.0.1', () => console.log(`Rotta sicura: http://127.0.0.1:${porta}${base}`));
