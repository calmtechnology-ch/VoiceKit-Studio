#!/usr/bin/env node
/**
 * Vérification automatisée de la distribution statique dist-web/ (VoiceKit Studio v0.6.0).
 *
 * Commande : npm run verify:web
 * Retourne un code de sortie non nul si une condition indispensable échoue.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { hasSecretFields, validateConfig } from '../public/js/configuration.js';
import { validateManifestStructure } from '../public/js/firmware/firmwareValidator.js';
import { APP_VERSION } from '../public/js/views/viewRouter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkFiles(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const list = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      list.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      list.push({
        fullPath: full,
        relPath: path.relative(baseDir, full).replace(/\\/g, '/'),
      });
    }
  }
  return list;
}

function loadLocalSecretValues(rootDir) {
  const secretsPath = path.join(rootDir, 'firmware', 'include', 'secrets.h');
  if (!fs.existsSync(secretsPath)) return [];
  const content = fs.readFileSync(secretsPath, 'utf8');
  const values = [];
  const regex = /^#define\s+(?:WIFI_SSID|WIFI_PASSWORD|GEMINI_API_KEY|GEMINI_KEY|OPENAI_API_KEY|OPENAI_KEY)\s+"([^"]+)"/gm;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const val = match[1];
    if (val && val.length >= 6) values.push(val);
  }
  return values;
}

export function verifyWebDistribution({
  rootDir = DEFAULT_ROOT,
  distDir = path.join(rootDir, 'dist-web'),
  silent = false,
} = {}) {
  const errors = [];
  const checks = [];

  function pass(msg) {
    checks.push(msg);
  }
  function fail(msg) {
    errors.push(msg);
  }

  if (!fs.existsSync(distDir)) {
    fail(`Répertoire dist-web introuvable : ${distDir}`);
    return { valid: false, errors, checks };
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const expectedAppVersion = APP_VERSION || pkg.version;

  // 1. Présence des fichiers requis
  const requiredFiles = [
    'index.html',
    'favicon.svg',
    '.nojekyll',
    'css/simple-mode.css',
    'css/firmware.css',
    'js/app.js',
    'js/platform/resourceResolver.js',
    'js/platform/browserCapabilities.js',
    'apps/interactive-quiz.json',
    'data/profiles.json',
    'data/firmware-catalog.json',
    'data/version.json',
    'vendor/esptool-js/bundle.js',
    'vendor/esptool-js/LICENSE',
  ];

  for (const rel of requiredFiles) {
    if (!fs.existsSync(path.join(distDir, rel))) {
      fail(`Fichier requis manquant : ${rel}`);
    }
  }
  if (errors.length === 0) {
    pass(`Tous les fichiers requis (${requiredFiles.length}) sont présents.`);
  }

  // 2. Vérification de index.html (runtime web, CSP, chemins relatifs)
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, 'utf8');
    if (!/<meta\s+name="voicekit-runtime"\s+content="web"\s*\/?>/i.test(html)) {
      fail('index.html ne déclare pas <meta name="voicekit-runtime" content="web" />.');
    }
    if (!/<meta\s+http-equiv="Content-Security-Policy"/i.test(html)) {
      fail('index.html ne contient pas de politique Content-Security-Policy (CSP).');
    }
    if (!html.includes(`VoiceKit Studio v${expectedAppVersion} · Web Edition · CalmTechnology`)) {
      fail('index.html ne contient pas le pied de page attendu pour la Web Edition.');
    }
    if (/(?:href|src)="\/(?!\/)/i.test(html)) {
      fail('index.html contient un chemin absolu commençant par "/" incompatible avec un sous-répertoire.');
    }
    pass('index.html valide (runtime=web, CSP présente, chemins relatifs).');
  }

  // 3. Vérification de data/version.json
  const versionPath = path.join(distDir, 'data', 'version.json');
  if (fs.existsSync(versionPath)) {
    try {
      const v = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
      if (v.appVersion !== expectedAppVersion) {
        fail(`data/version.json appVersion (${v.appVersion}) != APP_VERSION (${expectedAppVersion}).`);
      }
      if (v.edition !== 'web') {
        fail(`data/version.json edition invalide : ${v.edition}`);
      }
      if (v.complete !== true) {
        fail('Distribution incomplète (data/version.json complete !== true) : firmware générique manquant.');
      }
      pass(`data/version.json valide (v${v.appVersion}, buildId=${v.buildId}).`);
    } catch (err) {
      fail(`data/version.json invalide : ${err.message}`);
    }
  }

  // 4. Vérification de data/profiles.json
  const profilesPath = path.join(distDir, 'data', 'profiles.json');
  if (fs.existsSync(profilesPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(profilesPath, 'utf8'));
      if (!Array.isArray(data.profiles) || data.profiles.length === 0) {
        fail('data/profiles.json ne contient aucun profil.');
      } else {
        for (const item of data.profiles) {
          if (!item?.profile || hasSecretFields(item.profile)) {
            fail(`Profil invalide ou contenant des secrets dans data/profiles.json (${item?.file || '?'}).`);
          } else {
            const check = validateConfig(item.profile);
            if (!check.valid) {
              fail(`Profil ${item.file} invalide : ${check.errors.join(' | ')}`);
            }
          }
        }
        pass(`data/profiles.json valide (${data.profiles.length} profils intégrés sans secrets).`);
      }
    } catch (err) {
      fail(`data/profiles.json illisible : ${err.message}`);
    }
  }

  // 5. Vérification du catalogue firmware, des binaires et des SHA-256
  const fwCatalogPath = path.join(distDir, 'data', 'firmware-catalog.json');
  if (fs.existsSync(fwCatalogPath)) {
    try {
      const cat = JSON.parse(fs.readFileSync(fwCatalogPath, 'utf8'));
      if (!cat.available || !cat.manifest) {
        fail('data/firmware-catalog.json indique qu’aucun firmware générique n’est disponible.');
      } else {
        if (typeof cat.baseUrl !== 'string' || !cat.baseUrl || cat.baseUrl.startsWith('/')) {
          fail(`data/firmware-catalog.json baseUrl doit être relatif (observé : "${cat.baseUrl}").`);
        }
        if (cat.manifest.containsSecrets || cat.manifest.category === 'personal') {
          fail('Manifeste firmware refusé : contient des secrets ou catégorie personal.');
        }
        const mCheck = validateManifestStructure(cat.manifest);
        if (!mCheck.valid) {
          fail(`Manifeste firmware invalide : ${mCheck.errors.join(' | ')}`);
        } else {
          for (const entry of cat.manifest.files) {
            const binPath = path.join(distDir, cat.baseUrl, entry.path);
            if (!fs.existsSync(binPath)) {
              fail(`Binaire firmware manquant dans dist-web : ${cat.baseUrl}/${entry.path}`);
              continue;
            }
            const buf = fs.readFileSync(binPath);
            if (buf.byteLength !== entry.size) {
              fail(`Taille incorrecte pour ${entry.path} (attendu ${entry.size}, observé ${buf.byteLength}).`);
            }
            const sha = sha256Buffer(buf);
            if (sha !== String(entry.sha256 || '').toLowerCase()) {
              fail(`Empreinte SHA-256 incorrecte pour ${entry.path}.`);
            }
          }
          pass(
            `Firmware générique v${cat.manifest.firmwareVersion} vérifié (${cat.manifest.files.length} binaires, SHA-256 conformes).`
          );
        }
      }
    } catch (err) {
      fail(`data/firmware-catalog.json illisible : ${err.message}`);
    }
  }

  // 6. Contrôle absence de fichiers interdits, de secrets et de dépendances localhost / /api/
  const allFiles = walkFiles(distDir);
  const localSecretValues = loadLocalSecretValues(rootDir);
  const forbiddenNames = new Set(['server.js', 'secrets.h', '.env', 'package.json', 'package-lock.json']);
  const secretPatterns = [/AIza[0-9A-Za-z_-]{25,}/, /\bsk-[A-Za-z0-9_-]{20,}\b/];

  for (const file of allFiles) {
    const base = path.basename(file.relPath);
    if (forbiddenNames.has(base) || file.relPath.startsWith('node_modules/') || file.relPath.startsWith('.git/')) {
      fail(`Fichier interdit présent dans dist-web : ${file.relPath}`);
    }

    const buf = fs.readFileSync(file.fullPath);
    for (const secret of localSecretValues) {
      if (buf.includes(Buffer.from(secret, 'utf8'))) {
        fail(`Secret issu de secrets.h détecté dans dist-web/${file.relPath}`);
      }
    }

    const ext = path.extname(file.relPath).toLowerCase();
    if (['.html', '.js', '.mjs', '.css', '.json'].includes(ext) && !file.relPath.startsWith('vendor/')) {
      const text = buf.toString('utf8');
      for (const pat of secretPatterns) {
        if (pat.test(text)) {
          fail(`Motif de clé API suspect détecté dans dist-web/${file.relPath}`);
        }
      }
      if (ext === '.js' && /\bfetch\s*\(\s*['"`]\/api\//.test(text)) {
        fail(`Appel direct non résolu vers /api/ détecté dans dist-web/${file.relPath}`);
      }
      if (ext === '.js' && /\bimport\s*\(\s*['"`]\/vendor\//.test(text)) {
        fail(`Import absolu /vendor/ détecté dans dist-web/${file.relPath}`);
      }
      if (ext === '.js' && /(?:https?:\/\/(?:localhost|127\.0\.0\.1))/.test(text)) {
        fail(`Dépendance codée en dur à localhost/127.0.0.1 dans dist-web/${file.relPath}`);
      }
    }
  }

  if (errors.length === 0) {
    pass(`Audit sécurité & indépendance statique réussi (${allFiles.length} fichiers inspectés).`);
  }

  if (!silent) {
    for (const c of checks) {
      console.log(`[verify:web] OK : ${c}`);
    }
    for (const e of errors) {
      console.error(`[verify:web] ÉCHEC : ${e}`);
    }
    if (errors.length === 0) {
      console.log('[verify:web] SUCCÈS : dist-web/ est valide et prêt pour un hébergement statique HTTPS.');
    }
  }

  return { valid: errors.length === 0, errors, checks };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const result = verifyWebDistribution();
  if (!result.valid) {
    process.exit(1);
  }
}
