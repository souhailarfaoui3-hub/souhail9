// Petit serveur statique, sans dépendance, pour utiliser l'application en local.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT) || 8080;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
};

http.createServer(async (req, res) => {
  try {
    const chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const fichier = normalize(join(racine, chemin.endsWith('/') ? chemin + 'index.html' : chemin));
    if (!fichier.startsWith(racine.endsWith(sep) ? racine : racine + sep)) throw new Error('hors racine');
    const corps = await readFile(fichier);
    res.writeHead(200, { 'Content-Type': types[extname(fichier)] || 'application/octet-stream' });
    res.end(corps);
  } catch {
    res.writeHead(404).end('Introuvable');
  }
}).listen(port, '127.0.0.1', () => console.log(`Coach d'échecs : http://localhost:${port}`));
