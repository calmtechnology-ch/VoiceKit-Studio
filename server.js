'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const PROFILES_DIR = path.join(__dirname, 'profiles');
const OFFICIAL_FW_DIR = path.join(__dirname, 'firmware-packages', 'official');
const GENERIC_FW_DIR = path.join(__dirname, 'firmware-packages', 'generic');
const ESPTOOL_BUNDLE = path.join(__dirname, 'node_modules', 'esptool-js', 'bundle.js');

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

function serveExactFile(res, absolutePath, contentType) {
  fs.readFile(absolutePath, (err, content) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err.code === 'ENOENT' ? 'Fichier introuvable' : 'Erreur interne du serveur');
      return;
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

function findLocalGenericPackage() {
  if (!fs.existsSync(GENERIC_FW_DIR)) return null;
  let candidateDir = null;
  const latestPath = path.join(GENERIC_FW_DIR, 'latest.json');
  if (fs.existsSync(latestPath)) {
    try {
      const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
      if (latest && typeof latest.packageDir === 'string' && !latest.packageDir.includes('..')) {
        candidateDir = latest.packageDir;
      }
    } catch {
      // Fallback sur le scan des dossiers
    }
  }
  if (!candidateDir) {
    const entries = fs.readdirSync(GENERIC_FW_DIR, { withFileTypes: true });
    const dirs = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort().reverse();
    candidateDir = dirs[0] || null;
  }
  if (!candidateDir) return null;

  const manifestPath = path.resolve(GENERIC_FW_DIR, candidateDir, 'manifest.json');
  if (!manifestPath.startsWith(GENERIC_FW_DIR + path.sep) || !fs.existsSync(manifestPath)) {
    return null;
  }
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (manifest.containsSecrets || manifest.category === 'personal') {
      return null;
    }
    const header = fs.readFileSync(path.join(__dirname, 'firmware', 'include', 'Version.h'), 'utf8');
    const expected = header.match(/kFirmwareVersion\s*=\s*"([^"]+)"/)?.[1];
    if (!expected || manifest.firmwareVersion !== expected) return null;
    const dir = path.dirname(manifestPath);
    if (!Array.isArray(manifest.files) || !manifest.files.some(file => file.role === 'firmware')) return null;
    for (const file of manifest.files) {
      const binary = path.resolve(dir, file.path);
      if (!binary.startsWith(dir + path.sep)) return null;
      const stat = fs.statSync(binary);
      if (!stat.isFile() || stat.size !== file.size) return null;
    }
    return {
      source: 'local-generic',
      packageDir: candidateDir,
      baseUrl: `/firmware/generic/${encodeURIComponent(candidateDir)}`,
      manifest,
    };
  } catch {
    return null;
  }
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

    // Ressource locale esptool-js (aucun CDN)
    if (urlPath === '/vendor/esptool-js/bundle.js') {
      serveExactFile(res, ESPTOOL_BUNDLE, 'application/javascript; charset=utf-8');
      return;
    }

    // Catalogue des paquets génériques / officiels (jamais de binaires personnels)
    if (urlPath === '/api/firmware/catalog') {
      const genericPkg = findLocalGenericPackage();
      if (genericPkg) {
        sendJson(res, 200, { available: true, ...genericPkg });
        return;
      }
      const manifestPath = path.join(OFFICIAL_FW_DIR, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        try {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          if (!manifest.containsSecrets && manifest.category !== 'personal') {
            sendJson(res, 200, {
              available: true,
              source: 'official',
              baseUrl: '/firmware/official',
              manifest,
            });
            return;
          }
        } catch {
          // ignore
        }
      }
      sendJson(res, 200, { available: false, manifest: null });
      return;
    }

    if (urlPath.startsWith('/firmware/generic/')) {
      const rel = urlPath.slice('/firmware/generic/'.length);
      const segments = rel.split('/').filter(Boolean);
      if (segments.length < 2) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Fichier introuvable');
        return;
      }
      const pkgDir = decodeURIComponent(segments[0]);
      const pkgManifestPath = path.resolve(GENERIC_FW_DIR, pkgDir, 'manifest.json');
      if (!pkgManifestPath.startsWith(GENERIC_FW_DIR + path.sep) || !fs.existsSync(pkgManifestPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Paquet introuvable');
        return;
      }
      try {
        const m = JSON.parse(fs.readFileSync(pkgManifestPath, 'utf8'));
        if (m.containsSecrets || m.category === 'personal') {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Acces interdit');
          return;
        }
      } catch {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Acces interdit');
        return;
      }
      serveFile(res, GENERIC_FW_DIR, decodeURIComponent(rel));
      return;
    }

    // Catalogue des paquets officiels de distribution (uniquement s'ils existent réellement sans secrets)
    if (urlPath === '/api/firmware/official') {
      const manifestPath = path.join(OFFICIAL_FW_DIR, 'manifest.json');
      if (!fs.existsSync(manifestPath)) {
        sendJson(res, 200, { available: false, manifest: null });
        return;
      }
      try {
        const raw = fs.readFileSync(manifestPath, 'utf8');
        const manifest = JSON.parse(raw);
        if (manifest.containsSecrets || manifest.category === 'personal') {
          sendJson(res, 200, { available: false, manifest: null });
          return;
        }
        sendJson(res, 200, { available: true, manifest });
      } catch {
        sendJson(res, 200, { available: false, manifest: null });
      }
      return;
    }

    if (urlPath.startsWith('/firmware/official/')) {
      const rel = urlPath.slice('/firmware/official/'.length);
      serveFile(res, OFFICIAL_FW_DIR, rel);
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
