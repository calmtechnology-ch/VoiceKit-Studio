'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const PROFILES_DIR = path.join(__dirname, 'profiles');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(JSON.stringify(payload));
}

function serveFile(res, baseDir, relativePath) {
  const filePath = path.resolve(baseDir, relativePath);
  if (!filePath.startsWith(baseDir + path.sep) && filePath !== baseDir) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acces interdit');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Fichier introuvable');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Erreur interne du serveur');
      }
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (urlPath === '/api/profiles') {
      fs.readdir(PROFILES_DIR, (err, files) => {
        if (err) {
          sendJson(res, 200, { profiles: [] });
          return;
        }
        const jsonFiles = files.filter((f) => f.endsWith('.json')).sort();
        const profiles = [];
        for (const file of jsonFiles) {
          try {
            const raw = fs.readFileSync(path.join(PROFILES_DIR, file), 'utf8');
            const parsed = JSON.parse(raw);
            profiles.push({ file, profile: parsed });
          } catch {
            // Ignore malformed file
          }
        }
        sendJson(res, 200, { profiles });
      });
      return;
    }

    if (urlPath.startsWith('/profiles/')) {
      const rel = urlPath.slice('/profiles/'.length);
      serveFile(res, PROFILES_DIR, rel);
      return;
    }

    const relativePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    serveFile(res, PUBLIC_DIR, relativePath);
  });
}

if (require.main === module) {
  const pkg = require('./package.json');
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`VoiceKit-Studio v${pkg.version} demarre sur http://${HOST}:${PORT}`);
  });
}

module.exports = { createServer };
