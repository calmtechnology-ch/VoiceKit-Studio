#!/usr/bin/env node
/**
 * Outil développeur de génération du paquet de firmware générique distribuable
 * VoiceKit Studio (sans aucun secret personnel).
 *
 * Commande : npm run firmware:build:generic [-- --skip-build]
 *
 * 1. Compile l'environnement PlatformIO `m5stack-cores3-generic` (-DVOICEKIT_GENERIC_FIRMWARE=1)
 * 2. Vérifie l'exclusion totale de secrets.h (contrôle binaire sans jamais afficher de secret)
 * 3. Extrait les binaires et adresses réels via `pio project metadata`
 * 4. Calcule les tailles et empreintes SHA-256
 * 5. Vérifie la cohérence des partitions et génère manifest.json dans firmware-packages/generic/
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
const GENERIC_OUT_BASE = path.join(ROOT_DIR, 'firmware-packages', 'generic');
const TARGET_ENV = 'm5stack-cores3-generic';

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
    firmwareVersion: extract('kFirmwareVersion', null),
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
  const hasGenericEnv = /\[env:m5stack-cores3-generic\]/.test(ini);
  const hasGenericFlag = /-DVOICEKIT_GENERIC_FIRMWARE=1/.test(ini);
  if (!hasGenericEnv || !hasGenericFlag) {
    throw new Error('Environnement m5stack-cores3-generic ou drapeau -DVOICEKIT_GENERIC_FIRMWARE=1 absent de platformio.ini.');
  }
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

/**
 * Vérifie en mémoire qu'aucun identifiant réel défini dans secrets.h (s'il existe)
 * ni aucun marqueur fictif de secrets.example.h n'apparaît dans le binaire compilé.
 * Ne journalise ni n'affiche jamais aucune valeur de secret.
 */
function verifyNoSecretsInBinary(firmwareBinPath) {
  const binBuf = fs.readFileSync(firmwareBinPath);
  const forbiddenPlaceholders = [
    'VOTRE_RESEAU_WIFI',
    'VOTRE_MOT_DE_PASSE_WIFI',
    'VOTRE_CLE_API_GEMINI',
    'VOTRE_CLE_API_OPENAI',
  ];

  for (const ph of forbiddenPlaceholders) {
    if (binBuf.includes(Buffer.from(ph, 'utf8'))) {
      throw new Error('Contrôle sécurité échoué : valeur fictive de secrets.example.h détectée dans le binaire générique.');
    }
  }

  const secretsPath = path.join(FIRMWARE_DIR, 'include', 'secrets.h');
  if (fs.existsSync(secretsPath)) {
    const content = fs.readFileSync(secretsPath, 'utf8');
    const regex = /^#define\s+(?:WIFI_SSID|WIFI_PASSWORD|GEMINI_API_KEY|GEMINI_KEY|OPENAI_API_KEY|OPENAI_KEY)\s+"([^"]+)"/gm;
    let match;
    while ((match = regex.exec(content)) !== null) {
      const val = match[1];
      if (val && val.length >= 6 && binBuf.includes(Buffer.from(val, 'utf8'))) {
        throw new Error('Contrôle sécurité échoué : un identifiant personnel de secrets.h a été détecté dans le binaire générique.');
      }
    }
  }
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
  const iniInfo = readPlatformioIni();

  if (!skipBuild) {
    console.log(`[firmware:build:generic] Compilation PlatformIO (env: ${TARGET_ENV})...`);
    execFileSync(pioCmd, ['run', '-d', FIRMWARE_DIR, '-e', TARGET_ENV], { stdio: 'inherit' });
  } else {
    console.log('[firmware:build:generic] Option --skip-build active : utilisation du build générique existant.');
  }

  console.log('[firmware:build:generic] Lecture des métadonnées PlatformIO...');
  const metaJson = execFileSync(
    pioCmd,
    ['project', 'metadata', '-d', FIRMWARE_DIR, '-e', TARGET_ENV, '--json-output'],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }
  );
  const meta = JSON.parse(metaJson);
  const envMeta = meta[TARGET_ENV];
  if (!envMeta || !envMeta.extra) {
    throw new Error(`Métadonnées PlatformIO introuvables pour ${TARGET_ENV}.`);
  }

  const versionInfo = readVersionHeader();
  if (!versionInfo.firmwareVersion) throw new Error('Version du firmware absente de Version.h');
  const buildDir = path.join(FIRMWARE_DIR, '.pio', 'build', TARGET_ENV);
  const firmwareBinPath = path.join(buildDir, 'firmware.bin');
  if (!fs.existsSync(firmwareBinPath)) {
    throw new Error(`Fichier introuvable : ${firmwareBinPath}. Exécute d'abord la compilation.`);
  }

  console.log('[firmware:build:generic] Vérification de l’exclusion stricte des secrets...');
  verifyNoSecretsInBinary(firmwareBinPath);
  console.log('[firmware:build:generic] Contrôle sécurité OK : aucun secret personnel dans le binaire.');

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

  const pkgDirName = `voicekit-studio-v${versionInfo.firmwareVersion}-generic`;
  const outDir = path.join(GENERIC_OUT_BASE, pkgDirName);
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
    category: 'generic',
    buildVariant: 'generic',
    environment: TARGET_ENV,
    containsSecrets: false,
    builtAt: new Date().toISOString(),
    releaseNotes: [
      'Firmware générique sans secrets compilés.',
      'Configuration du Wi-Fi et des clés Gemini / OpenAI directement depuis VoiceKit Studio.',
      'Écran du CoreS3 et autorisation USB en français ou en anglais (FR / EN).',
      'Fonctionnement autonome conservé sans ordinateur.',
    ],
    signature: {
      status: 'unsigned-local',
      algorithm: 'ed25519',
      note: 'Les empreintes SHA-256 vérifient l’intégrité des fichiers ; la signature cryptographique d’authenticité est appliquée lors de la publication officielle.',
    },
    files: manifestFiles,
  };

  const check = validateManifestStructure(manifest);
  if (!check.valid) {
    throw new Error(`Manifeste générique invalide : ${check.errors.join(' | ')}`);
  }

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const latestPointer = {
    packageDir: pkgDirName,
    firmwareVersion: versionInfo.firmwareVersion,
    voiceKitVersion: versionInfo.voiceKitVersion,
    updatedAt: manifest.builtAt,
  };
  fs.writeFileSync(path.join(GENERIC_OUT_BASE, 'latest.json'), JSON.stringify(latestPointer, null, 2) + '\n', 'utf8');

  console.log(`[firmware:build:generic] Paquet générique prêt : ${outDir}`);
  console.log(`[firmware:build:generic] Version : v${versionInfo.firmwareVersion} (VoiceKit v${versionInfo.voiceKitVersion})`);
}

try {
  main();
} catch (err) {
  console.error(`[firmware:build:generic] ERREUR : ${err.message}`);
  process.exit(1);
}
