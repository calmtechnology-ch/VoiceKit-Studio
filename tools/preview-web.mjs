#!/usr/bin/env node
/**
 * Serveur de fichiers statiques pur pour prévisualiser dist-web/.
 *
 * Commande :
 *   npm run preview:web
 *   npm run preview:web -- --base-path /VoiceKit-Studio --port 4173
 *
 * Ne reproduit AUCUNE route API de server.js : toute requête vers /api/*
 * retourne HTTP 404 afin de détecter toute dépendance résiduelle au serveur local.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DIST_DIR = path.resolve(__dirname, '..', 'dist-web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
};

function normalizeBasePath(raw) {
  const trimmed = String(raw || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.replace(/\/+$/, '');
}

export function createStaticWebServer({ distDir = DEFAULT_DIST_DIR, basePath = '/' } = {}) {
  const resolvedDist = path.resolve(distDir);
  const normalizedBase = normalizeBasePath(basePath);

  return http.createServer((req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];

    if (normalizedBase !== '/') {
      if (rawUrl === normalizedBase) {
        res.writeHead(302, { Location: `${normalizedBase}/` });
        res.end();
        return;
      }
      if (!rawUrl.startsWith(`${normalizedBase}/`)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Fichier introuvable (hors base-path statique)');
        return;
      }
    }

    const stripped = normalizedBase === '/' ? rawUrl : rawUrl.slice(normalizedBase.length);
    const relativePath = stripped === '/' || stripped === '' ? 'index.html' : decodeURIComponent(stripped.replace(/^\/+/, ''));

    const fullPath = path.resolve(resolvedDist, relativePath);
    if (!fullPath.startsWith(resolvedDist + path.sep) && fullPath !== resolvedDist) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acces interdit');
      return;
    }

    fs.stat(fullPath, (statErr, stat) => {
      if (statErr || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Fichier introuvable');
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      fs.readFile(fullPath, (readErr, data) => {
        if (readErr) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Erreur interne');
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        res.end(data);
      });
    });
  });
}

function parseCliArgs(argv) {
  const args = {
    port: Number(process.env.PORT) || 4173,
    host: process.env.HOST || '127.0.0.1',
    basePath: process.env.BASE_PATH || '/',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--port' && argv[i + 1]) {
      args.port = Number(argv[++i]);
    } else if (a === '--host' && argv[i + 1]) {
      args.host = argv[++i];
    } else if (a === '--base-path' && argv[i + 1]) {
      args.basePath = argv[++i];
    }
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  if (!fs.existsSync(path.join(DEFAULT_DIST_DIR, 'index.html'))) {
    console.error('[preview:web] ERREUR : dist-web/index.html introuvable. Exécutez d’abord « npm run build:web ».');
    process.exit(1);
  }
  const { port, host, basePath } = parseCliArgs(process.argv.slice(2));
  const normalizedBase = normalizeBasePath(basePath);
  const server = createStaticWebServer({ distDir: DEFAULT_DIST_DIR, basePath: normalizedBase });
  server.listen(port, host, () => {
    const suffix = normalizedBase === '/' ? '/' : `${normalizedBase}/`;
    console.log(`[preview:web] Prévisualisation statique de dist-web/ sur http://${host}:${port}${suffix}`);
    console.log('[preview:web] Serveur strictement statique (aucune route /api/* de server.js).');
  });
}
