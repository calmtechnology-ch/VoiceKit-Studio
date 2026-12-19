#!/usr/bin/env node
/**
 * Script de génération reproductible de VoiceKit Studio — Web Edition (dist-web/).
 *
 * Commande : npm run build:web [-- --allow-missing-firmware]
 *
 * Produit un répertoire dist-web/ autonome, hébergeable en HTTPS statique
 * (GitHub Pages, sous-répertoire quelconque ou domaine personnalisé) sans server.js.
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hasSecretFields,
  stripSecretsAndUnknownFields,
  validateConfig,
} from '../public/js/configuration.js';
import { validateManifestStructure } from '../public/js/firmware/firmwareValidator.js';
import { APP_VERSION } from '../public/js/views/viewRouter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const ALLOWED_PUBLIC_EXTENSIONS = new Set(['.css', '.js', '.mjs', '.svg', '.png', '.ico', '.json']);

export const WEB_CSP_CONTENT =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return { size: buf.byteLength, sha256: sha256Buffer(buf) };
}

function getGitRevision(rootDir) {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return 'unknown';
  }
}

function walkFilesSorted(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFilesSorted(full, baseDir));
    } else if (entry.isFile()) {
      results.push({
        fullPath: full,
        relPath: path.relative(baseDir, full).replace(/\\/g, '/'),
      });
    }
  }
  return results;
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
    if (val && val.length >= 6) {
      values.push(val);
    }
  }
  return values;
}

function assertNoSecretsInBuffer(buf, label, localSecretValues) {
  const forbiddenPlaceholders = [
    'VOTRE_RESEAU_WIFI',
    'VOTRE_MOT_DE_PASSE_WIFI',
    'VOTRE_CLE_API_GEMINI',
    'VOTRE_CLE_API_OPENAI',
  ];
  for (const ph of forbiddenPlaceholders) {
    if (buf.includes(Buffer.from(ph, 'utf8'))) {
      throw new Error(`Sécurité : marqueur interdit détecté dans ${label}.`);
    }
  }
  for (const secret of localSecretValues) {
    if (buf.includes(Buffer.from(secret, 'utf8'))) {
      throw new Error(`Sécurité : valeur issue de secrets.h détectée dans ${label}.`);
    }
  }
}

function findValidatedGenericFirmware(rootDir, localSecretValues) {
  const genericBase = path.join(rootDir, 'firmware-packages', 'generic');
  if (!fs.existsSync(genericBase)) return null;

  let pkgDir = null;
  const latestPath = path.join(genericBase, 'latest.json');
  if (fs.existsSync(latestPath)) {
    try {
      const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
      if (latest && typeof latest.packageDir === 'string' && !latest.packageDir.includes('..')) {
        pkgDir = latest.packageDir;
      }
    } catch {
      // Fallback ci-dessous
    }
  }

  if (!pkgDir) {
    const dirs = fs
      .readdirSync(genericBase, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()
      .reverse();
    pkgDir = dirs[0] || null;
  }

  if (!pkgDir) return null;

  const pkgPath = path.resolve(genericBase, pkgDir);
  if (!pkgPath.startsWith(genericBase + path.sep)) return null;

  const manifestPath = path.join(pkgPath, 'manifest.json');
  if (!fs.existsSync(manifestPath)) return null;

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.containsSecrets || manifest.category === 'personal') {
    throw new Error(`Paquet firmware refusé (${pkgDir}) : marqué comme contenant des secrets ou personnel.`);
  }

  const structCheck = validateManifestStructure(manifest);
  if (!structCheck.valid) {
    throw new Error(`Manifeste générique invalide (${pkgDir}) : ${structCheck.errors.join(' | ')}`);
  }

  // Prevent packaging stale binaries from an earlier checkout.
  const header = path.join(rootDir, 'firmware', 'include', 'Version.h');
  if (fs.existsSync(header)) {
    const sourceVersion = fs.readFileSync(header, 'utf8').match(/kFirmwareVersion\s*=\s*"([^"]+)"/)?.[1];
    if (!sourceVersion || manifest.firmwareVersion !== sourceVersion) {
      throw new Error(`Firmware générique ${manifest.firmwareVersion} incompatible avec Version.h (${sourceVersion}). Relancez npm run firmware:build:generic.`);
    }
  }

  const verifiedFiles = [];
  for (const entry of manifest.files) {
    const binPath = path.resolve(pkgPath, entry.path);
    if (!binPath.startsWith(pkgPath + path.sep) || !fs.existsSync(binPath)) {
      throw new Error(`Fichier binaire manquant dans ${pkgDir} : ${entry.path}`);
    }
    const buf = fs.readFileSync(binPath);
    if (buf.byteLength !== entry.size) {
      throw new Error(`Taille incorrecte pour ${entry.path} (attendu ${entry.size}, observé ${buf.byteLength}).`);
    }
    const actualSha = sha256Buffer(buf);
    if (actualSha !== String(entry.sha256 || '').toLowerCase()) {
      throw new Error(`Empreinte SHA-256 invalide pour ${entry.path}.`);
    }
    assertNoSecretsInBuffer(buf, `firmware/${pkgDir}/${entry.path}`, localSecretValues);
    verifiedFiles.push({ entry, sourcePath: binPath });
  }

  return {
    packageDir: pkgDir,
    manifest,
    verifiedFiles,
  };
}

function computeDeterministicBuildId(appVersion, inputHashes) {
  const h = crypto.createHash('sha256');
  h.update(appVersion);
  for (const item of inputHashes.sort()) {
    h.update('|');
    h.update(item);
  }
  return `${appVersion}-${h.digest('hex').slice(0, 8)}`;
}

export function buildWebEdition({
  rootDir = DEFAULT_ROOT,
  outDir = path.join(rootDir, 'dist-web'),
  allowMissingFirmware = false,
  silent = false,
} = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const appVersion = APP_VERSION || pkg.version;
  const esptoolPkgPath = path.join(rootDir, 'node_modules', 'esptool-js', 'package.json');
  const esptoolBundleSrc = path.join(rootDir, 'node_modules', 'esptool-js', 'bundle.js');
  const esptoolLicenseSrc = path.join(rootDir, 'node_modules', 'esptool-js', 'LICENSE');

  if (!fs.existsSync(esptoolBundleSrc)) {
    throw new Error('Dépendance esptool-js/bundle.js introuvable. Exécutez « npm install ».');
  }
  const esptoolPkg = fs.existsSync(esptoolPkgPath)
    ? JSON.parse(fs.readFileSync(esptoolPkgPath, 'utf8'))
    : { version: 'unknown', license: 'Apache-2.0' };

  const localSecretValues = loadLocalSecretValues(rootDir);

  // 1. Vérifier le firmware générique avant d'écrire la distribution
  const genericFw = findValidatedGenericFirmware(rootDir, localSecretValues);
  if (!genericFw && !allowMissingFirmware) {
    throw new Error(
      'Paquet de firmware générique validé introuvable dans firmware-packages/generic/. ' +
        'Exécutez « npm run firmware:build:generic » avant « npm run build:web » ' +
        '(ou utilisez --allow-missing-firmware uniquement pour un build de développement non publiable).'
    );
  }

  // 2. Nettoyer uniquement dist-web/
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const inputHashes = [];

  // 3. Copier les ressources publiques selon la liste explicite autorisée
  const publicDir = path.join(rootDir, 'public');
  const publicFiles = walkFilesSorted(publicDir);
  for (const file of publicFiles) {
    if (file.relPath === 'index.html') continue; // généré à l'étape 8
    const ext = path.extname(file.relPath).toLowerCase();
    if (!ALLOWED_PUBLIC_EXTENSIONS.has(ext)) continue;

    const dest = path.join(outDir, file.relPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const buf = fs.readFileSync(file.fullPath);
    assertNoSecretsInBuffer(buf, `public/${file.relPath}`, localSecretValues);
    fs.writeFileSync(dest, buf);
    inputHashes.push(`${file.relPath}:${sha256Buffer(buf)}`);
  }

  // 4. .nojekyll pour GitHub Pages
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');

  // 5. Profils intégrés -> dist-web/profiles/ et dist-web/data/profiles.json
  const profilesDir = path.join(rootDir, 'profiles');
  const profileFiles = fs
    .readdirSync(profilesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const catalogProfiles = [];

  fs.mkdirSync(path.join(outDir, 'profiles'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });

  for (const file of profileFiles) {
    const srcPath = path.join(profilesDir, file);
    const raw = fs.readFileSync(srcPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (hasSecretFields(parsed)) {
      throw new Error(`Profil intégré refusé (${file}) : champs secrets détectés.`);
    }
    const clean = stripSecretsAndUnknownFields(parsed);
    const check = validateConfig(clean);
    if (!check.valid) {
      throw new Error(`Profil intégré invalide (${file}) : ${check.errors.join(' | ')}`);
    }
    const formatted = JSON.stringify(clean, null, 2) + '\n';
    fs.writeFileSync(path.join(outDir, 'profiles', file), formatted, 'utf8');
    catalogProfiles.push({ file, profile: clean });
    inputHashes.push(`profiles/${file}:${sha256Buffer(Buffer.from(formatted, 'utf8'))}`);
  }

  fs.writeFileSync(
    path.join(outDir, 'data', 'profiles.json'),
    JSON.stringify({ profiles: catalogProfiles }, null, 2) + '\n',
    'utf8'
  );

  // 6. Catalogue firmware & binaires génériques (sans secrets)
  let firmwareCatalog;
  if (genericFw) {
    const fwRelBase = `firmware/generic/${genericFw.packageDir}`;
    const fwOutDir = path.join(outDir, 'firmware', 'generic', genericFw.packageDir);
    fs.mkdirSync(fwOutDir, { recursive: true });

    for (const item of genericFw.verifiedFiles) {
      const dest = path.join(fwOutDir, item.entry.path);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(item.sourcePath, dest);
      inputHashes.push(`${fwRelBase}/${item.entry.path}:${item.entry.sha256}`);
    }

    const manifestJson = JSON.stringify(genericFw.manifest, null, 2) + '\n';
    fs.writeFileSync(path.join(fwOutDir, 'manifest.json'), manifestJson, 'utf8');
    inputHashes.push(`${fwRelBase}/manifest.json:${sha256Buffer(Buffer.from(manifestJson, 'utf8'))}`);

    firmwareCatalog = {
      available: true,
      source: 'web-static',
      packageDir: genericFw.packageDir,
      baseUrl: fwRelBase,
      manifest: genericFw.manifest,
    };
  } else {
    firmwareCatalog = {
      available: false,
      source: 'web-static',
      incomplete: true,
      note: 'Build de développement sans paquet de firmware générique (non publiable).',
      manifest: null,
    };
  }

  fs.writeFileSync(
    path.join(outDir, 'data', 'firmware-catalog.json'),
    JSON.stringify(firmwareCatalog, null, 2) + '\n',
    'utf8'
  );

  // 7. Intégration locale de esptool-js (bundle + licence Apache-2.0)
  const vendorDir = path.join(outDir, 'vendor', 'esptool-js');
  fs.mkdirSync(vendorDir, { recursive: true });
  fs.copyFileSync(esptoolBundleSrc, path.join(vendorDir, 'bundle.js'));
  if (fs.existsSync(esptoolLicenseSrc)) {
    fs.copyFileSync(esptoolLicenseSrc, path.join(vendorDir, 'LICENSE'));
  }
  const esptoolHash = sha256File(esptoolBundleSrc).sha256;
  inputHashes.push(`vendor/esptool-js/bundle.js:${esptoolHash}`);

  // 8. Génération de dist-web/index.html (runtime web, CSP, cache-busting)
  const buildId = computeDeterministicBuildId(appVersion, inputHashes);
  let indexHtml = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');

  indexHtml = indexHtml.replace(
    '<meta name="voicekit-runtime" content="local" />',
    `<meta name="voicekit-runtime" content="web" />\n  <meta http-equiv="Content-Security-Policy" content="${WEB_CSP_CONTENT}" />`
  );
  indexHtml = indexHtml.replace('href="css/simple-mode.css"', `href="css/simple-mode.css?v=${buildId}"`);
  indexHtml = indexHtml.replace('href="css/firmware.css"', `href="css/firmware.css?v=${buildId}"`);
  indexHtml = indexHtml.replace('src="js/app.js"', `src="js/app.js?v=${buildId}"`);
  indexHtml = indexHtml.replace(
    `VoiceKit Studio v${appVersion} · Local Edition · CalmTechnology`,
    `VoiceKit Studio v${appVersion} · Web Edition · CalmTechnology`
  );

  fs.writeFileSync(path.join(outDir, 'index.html'), indexHtml, 'utf8');

  // 9. Génération de dist-web/data/version.json
  const gitCommit = getGitRevision(rootDir);
  const versionPayload = {
    appVersion,
    edition: 'web',
    complete: Boolean(genericFw),
    firmwareVersion: genericFw?.manifest?.firmwareVersion || null,
    voiceKitVersion: genericFw?.manifest?.voiceKitVersion || null,
    esptoolVersion: esptoolPkg.version,
    esptoolLicense: esptoolPkg.license || 'Apache-2.0',
    buildId,
    gitCommit,
  };
  fs.writeFileSync(
    path.join(outDir, 'data', 'version.json'),
    JSON.stringify(versionPayload, null, 2) + '\n',
    'utf8'
  );

  // 10. Calcul du rapport synthétique
  const allDistFiles = walkFilesSorted(outDir);
  let totalBytes = 0;
  for (const f of allDistFiles) {
    totalBytes += fs.statSync(f.fullPath).size;
  }

  const report = {
    outDir,
    appVersion,
    buildId,
    gitCommit,
    complete: Boolean(genericFw),
    firmwareVersion: genericFw?.manifest?.firmwareVersion || null,
    profilesCount: catalogProfiles.length,
    esptoolVersion: esptoolPkg.version,
    fileCount: allDistFiles.length,
    totalBytes,
  };

  if (!silent) {
    const sizeMb = (totalBytes / (1024 * 1024)).toFixed(2);
    console.log(`[build:web] VoiceKit Studio v${appVersion} (Web Edition) généré dans ${outDir}`);
    console.log(`[build:web] Build ID      : ${buildId} (git: ${gitCommit})`);
    console.log(`[build:web] Profils       : ${catalogProfiles.length} intégrés -> data/profiles.json`);
    console.log(
      `[build:web] Firmware      : ${
        genericFw
          ? `v${genericFw.manifest.firmwareVersion} (${genericFw.packageDir}, sans secrets)`
          : 'ABSENT (mode développement non publiable)'
      }`
    );
    console.log(`[build:web] esptool-js    : v${esptoolPkg.version} (${esptoolPkg.license || 'Apache-2.0'})`);
    console.log(`[build:web] Distribution  : ${allDistFiles.length} fichiers, ${sizeMb} Mo (${totalBytes} octets)`);
  }

  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const allowMissingFirmware = process.argv.includes('--allow-missing-firmware');
  try {
    buildWebEdition({ allowMissingFirmware });
  } catch (err) {
    console.error(`[build:web] ERREUR : ${err.message}`);
    process.exit(1);
  }
}
