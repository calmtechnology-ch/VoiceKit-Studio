#!/usr/bin/env node
/**
 * Outil développeur de préparation des paquets de firmware VoiceKit Studio (v0.3.0).
 *
 * Commande : npm run firmware:build [-- --skip-build]
 *
 * 1. Compile le firmware CoreS3 avec PlatformIO (pio run -d firmware)
 * 2. Extrait les fichiers et adresses réels depuis `pio project metadata -d firmware --json-output`
 * 3. Vérifie la présence de secrets.h (catégorie "personal" -> firmware-packages/local/, jamais public/)
 * 4. Calcule les tailles exactes et empreintes SHA-256
 * 5. Vérifie la cohérence des plages mémoire et génère manifest.json
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateManifestStructure } from '../public/js/firmware/firmwareValidator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FIRMWARE_DIR = path.join(ROOT_DIR, 'firmware');
const LOCAL_OUT_BASE = path.join(ROOT_DIR, 'firmware-packages', 'local');

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  return { size: buf.byteLength, sha256: hash };
}

function readVersionHeader() {
  const versionH = fs.readFileSync(path.join(FIRMWARE_DIR, 'include', 'Version.h'), 'utf8');
  const extract = (name, fallback) => {
    const m = versionH.match(new RegExp(`${name}\\s*=\\s*"([^"]+)"`));
    return m ? m[1] : fallback;
  };
  return {
    product: extract('kFirmwareName', 'VoiceKit-Studio'),
    firmwareVersion: extract('kFirmwareVersion', '0.1.0.2'),
    voiceKitVersion: extract('kVoiceKitExpectedVersion', '0.6.7.2'),
    boardName: extract('kBoardName', 'M5Stack-CoreS3'),
  };
}

function readPlatformioIni() {
  const ini = fs.readFileSync(path.join(FIRMWARE_DIR, 'platformio.ini'), 'utf8');
  const getVal = (key, fallback) => {
    const m = ini.match(new RegExp(`^${key.replace(/\./g, '\\.')}\\s*=\\s*(.+)$`, 'm'));
    return m ? m[1].trim() : fallback;
  };
  const fFlashRaw = getVal('board_build.f_flash', '80000000L');
  const flashFreq = fFlashRaw.startsWith('80') ? '80m' : '40m';
  const partitionsRaw = getVal('board_build.partitions', 'default_16MB.csv');
  const partitionScheme = partitionsRaw.replace(/\.csv$/i, '');
  return {
    board: getVal('board', 'm5stack-cores3'),
    flashMode: getVal('board_build.flash_mode', 'dio').toLowerCase(),
    flashFreq,
    flashSize: partitionScheme.includes('16MB') ? '16MB' : '8MB',
    partitionScheme,
  };
}

function detectPersonalSecrets() {
  const secretsPath = path.join(FIRMWARE_DIR, 'include', 'secrets.h');
  if (!fs.existsSync(secretsPath)) return false;
  // Vérification sans jamais journaliser ni exposer le contenu des secrets
  const content = fs.readFileSync(secretsPath, 'utf8');
  return (
    /#define\s+WIFI_SSID\s+"[^"]+"/m.test(content) ||
    /#define\s+GEMINI_API_KEY\s+"[^"]+"/m.test(content) ||
    /#define\s+OPENAI_API_KEY\s+"[^"]+"/m.test(content)
  );
}

function inferRoleFromFilename(filename) {
  const lower = filename.toLowerCase();
  if (lower.includes('bootloader')) return 'bootloader';
  if (lower.includes('partition')) return 'partitions';
  if (lower.includes('boot_app0') || lower.includes('ota')) return 'boot_app0';
  return 'firmware';
}

function main() {
  const skipBuild = process.argv.includes('--skip-build');
  const pioCmd = process.platform === 'win32' ? 'pio.exe' : 'pio';

  if (!skipBuild) {
    console.log('[firmware:build] Compilation PlatformIO (env: m5stack-cores3)...');
    execFileSync(pioCmd, ['run', '-d', FIRMWARE_DIR], { stdio: 'inherit' });
  } else {
    console.log('[firmware:build] Option --skip-build active : utilisation du build PlatformIO existant.');
  }

  console.log('[firmware:build] Lecture des métadonnées PlatformIO vérifiées...');
  const metaJson = execFileSync(pioCmd, ['project', 'metadata', '-d', FIRMWARE_DIR, '--json-output'], {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const meta = JSON.parse(metaJson);
  const envMeta = meta['m5stack-cores3'];
  if (!envMeta || !envMeta.extra) {
    throw new Error('Métadonnées PlatformIO introuvables pour m5stack-cores3.');
  }

  const versionInfo = readVersionHeader();
  const iniInfo = readPlatformioIni();
  const hasPersonalSecrets = detectPersonalSecrets();

  const buildDir = path.join(FIRMWARE_DIR, '.pio', 'build', 'm5stack-cores3');
  const firmwareBinPath = path.join(buildDir, 'firmware.bin');
  if (!fs.existsSync(firmwareBinPath)) {
    throw new Error(`Fichier introuvable : ${firmwareBinPath}. Exécute d’abord « pio run -d firmware ».`);
  }

  const rawImages = [
    ...(envMeta.extra.flash_images || []).map((img) => ({
      role: inferRoleFromFilename(path.basename(img.path)),
      sourcePath: img.path,
      filename: path.basename(img.path),
      offset: img.offset,
    })),
    {
      role: 'firmware',
      sourcePath: firmwareBinPath,
      filename: 'firmware.bin',
      offset: envMeta.extra.application_offset || '0x10000',
    },
  ];

  const category = hasPersonalSecrets ? 'personal' : 'distribution';
  const outDirName = `voicekit-studio-v${versionInfo.firmwareVersion}-${category}`;
  const outDir = path.join(LOCAL_OUT_BASE, outDirName);
  fs.mkdirSync(outDir, { recursive: true });

  const manifestFiles = [];
  for (const img of rawImages) {
    if (!fs.existsSync(img.sourcePath)) {
      throw new Error(`Image requise introuvable : ${img.sourcePath}`);
    }
    const destPath = path.join(outDir, img.filename);
    fs.copyFileSync(img.sourcePath, destPath);
    const { size, sha256 } = sha256File(destPath);
    manifestFiles.push({
      role: img.role,
      path: img.filename,
      offset: img.offset,
      size,
      sha256,
    });
  }

  const manifest = {
    schemaVersion: 1,
    product: versionInfo.product,
    firmwareVersion: versionInfo.firmwareVersion,
    voiceKitVersion: versionInfo.voiceKitVersion,
    targetBoard: iniInfo.board,
    targetChip: 'ESP32-S3',
    flashSize: iniInfo.flashSize,
    flashMode: iniInfo.flashMode,
    flashFreq: iniInfo.flashFreq,
    partitionScheme: iniInfo.partitionScheme,
    packageType: 'full',
    nvsPreservedOnUpdate: true,
    category,
    containsSecrets: hasPersonalSecrets,
    builtAt: new Date().toISOString(),
    files: manifestFiles,
  };

  const check = validateManifestStructure(manifest);
  if (!check.valid) {
    throw new Error(`Manifeste généré invalide : ${check.errors.join(' | ')}`);
  }

  const manifestPath = path.join(outDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log(`[firmware:build] Paquet généré avec succès : ${outDir}`);
  console.log(`[firmware:build] Catégorie : ${category} (containsSecrets=${hasPersonalSecrets})`);
  if (hasPersonalSecrets) {
    console.log('[firmware:build] SÉCURITÉ : ce paquet contient tes secrets compilés (secrets.h). Il est exclu de Git et ne doit pas être partagé.');
  }
}

try {
  main();
} catch (err) {
  console.error(`[firmware:build] ERREUR : ${err.message}`);
  process.exit(1);
}
