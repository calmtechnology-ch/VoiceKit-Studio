import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

import {
  DEFAULT_VOICE_CATALOG,
  cloneConfig,
  computeConfigPatch,
  createDefaultConfig,
  doesPatchRequireReconnect,
  hasSecretFields,
} from '../public/js/configuration.js';
import { createConfigSyncController } from '../public/js/configSyncController.js';
import { createProfilesManager } from '../public/js/profiles.js';
import {
  selectFilesForFlashMode,
} from '../public/js/firmware/firmwareManifest.js';
import {
  checkChipCompatibility,
  checkMemoryRanges,
  computeSha256Hex,
  validateManifestStructure,
  verifyPackageFiles,
} from '../public/js/firmware/firmwareValidator.js';
import { createSerialPortCoordinator } from '../public/js/firmware/serialPortCoordinator.js';
import { computeMd5Hex } from '../public/js/firmware/firmwareFlasher.js';

const require = createRequire(import.meta.url);
const { createServer } = require('../server.js');

async function buildValidTestPackage() {
  const bootloader = new Uint8Array([0xe9, 0x01, 0x02, 0x03]);
  const partitions = new Uint8Array([0xaa, 0x50, 0x01, 0x02]);
  const bootApp0 = new Uint8Array([0xff, 0xff, 0x00, 0x00]);
  const firmware = new Uint8Array([0xe9, 0x10, 0x20, 0x30, 0x40, 0x50]);

  const files = [
    { role: 'bootloader', path: 'bootloader.bin', offset: '0x0000', size: bootloader.byteLength, sha256: await computeSha256Hex(bootloader) },
    { role: 'partitions', path: 'partitions.bin', offset: '0x8000', size: partitions.byteLength, sha256: await computeSha256Hex(partitions) },
    { role: 'boot_app0', path: 'boot_app0.bin', offset: '0xe000', size: bootApp0.byteLength, sha256: await computeSha256Hex(bootApp0) },
    { role: 'firmware', path: 'firmware.bin', offset: '0x10000', size: firmware.byteLength, sha256: await computeSha256Hex(firmware) },
  ];

  const manifest = {
    schemaVersion: 1,
    product: 'VoiceKit-Studio',
    firmwareVersion: '0.1.0.2',
    voiceKitVersion: '0.6.7.2',
    targetBoard: 'm5stack-cores3',
    targetChip: 'ESP32-S3',
    flashSize: '16MB',
    flashMode: 'dio',
    flashFreq: '80m',
    partitionScheme: 'default_16MB',
    packageType: 'full',
    nvsPreservedOnUpdate: true,
    category: 'personal',
    containsSecrets: true,
    files,
  };

  const fileMap = new Map([
    ['bootloader.bin', bootloader],
    ['partitions.bin', partitions],
    ['boot_app0.bin', bootApp0],
    ['firmware.bin', firmware],
  ]);

  return { manifest, fileMap };
}

test('v0.3.0 — Suppression complète des dépendances au mode Expert et au bouton Essayer', () => {
  assert.equal(fs.existsSync(path.resolve('public/js/ui.js')), false);
  assert.equal(fs.existsSync(path.resolve('public/css/style.css')), false);

  const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  assert.equal(html.includes('expert-shell'), false);
  assert.equal(html.includes('mode-btn-expert'), false);
  assert.equal(html.includes('simple-btn-try'), false);
  assert.equal(html.includes('style.css'), false);
  assert.match(html, /id="btn-advanced-settings"/);
  assert.match(html, /id="firmware-dialog"/);

  const appJs = fs.readFileSync(path.resolve('public/js/app.js'), 'utf8');
  assert.equal(appJs.includes('./ui.js'), false);
  assert.equal(appJs.includes('UI_MODE_STORAGE_KEY'), false);
  assert.equal(appJs.includes('simple-btn-try'), false);

  // Vérification qu'aucun binaire personnel n'existe dans public/
  const publicFiles = fs.readdirSync(path.resolve('public'), { recursive: true });
  assert.equal(publicFiles.some((f) => String(f).endsWith('.bin')), false, 'Aucun binaire .bin dans public/');

  const gitignore = fs.readFileSync(path.resolve('.gitignore'), 'utf8');
  assert.match(gitignore, /firmware-packages\/local\//);
  assert.match(gitignore, /\*\.bin/);
});

test('v0.3.0 — Application automatique en RAM, regroupement des modifications et absence d’écriture NVS', async () => {
  const base = createDefaultConfig();
  const state = {
    connectionState: 'connected',
    voiceCatalog: cloneConfig(DEFAULT_VOICE_CATALOG),
    voicePreviewPhase: 'idle',
    deviceStatus: { state: 'READY', audioPlaying: false },
    draftConfig: cloneConfig(base),
    appliedConfig: cloneConfig(base),
    savedConfig: cloneConfig(base),
  };

  const sentCalls = [];
  let nvsWrites = 0;
  const fakeSerial = {
    isConnected: () => true,
    async applyConfig(patch, opts) {
      sentCalls.push({ patch: cloneConfig(patch), opts });
      const active = { ...cloneConfig(state.appliedConfig), ...patch };
      return { ok: true, data: { accepted: true, async: Boolean(opts?.expectsReconnect), active } };
    },
    async saveConfig() {
      nvsWrites += 1;
      return { ok: true };
    },
  };

  const sync = createConfigSyncController({
    serial: fakeSerial,
    getState: () => state,
    onAppliedConfig: (cfg) => { state.appliedConfig = cfg; },
    defaultDebounceMs: 30,
  });

  // 1. Modifications successives rapides (volume 70 -> 75 -> 80) : regroupées en 1 seul appel
  state.draftConfig.volume = 70;
  sync.scheduleApply({ debounceMs: 30 });
  state.draftConfig.volume = 75;
  sync.scheduleApply({ debounceMs: 30 });
  state.draftConfig.volume = 80;
  sync.scheduleApply({ debounceMs: 30 });

  await new Promise((r) => setTimeout(r, 70));
  assert.equal(sentCalls.length, 1, 'Les modifications rapides doivent être regroupées en 1 seul apply_config');
  assert.deepEqual(sentCalls[0].patch, { volume: 80 });
  assert.equal(sentCalls[0].opts.expectsReconnect, false);
  assert.equal(nvsWrites, 0, 'Aucune écriture NVS automatique');

  // 2. Modification identique : aucun envoi inutile
  const noOp = sync.scheduleApply({ immediate: true });
  assert.equal(noOp.scheduled, false);
  assert.equal(noOp.reason, 'UNCHANGED');
  assert.equal(sentCalls.length, 1);

  // 3. Changement de fournisseur : regroupe provider + voice + champs vocaux avec expectsReconnect=true
  state.draftConfig.provider = 'openai';
  state.draftConfig.voice = 'alloy';
  const patch = computeConfigPatch(state.draftConfig, state.appliedConfig);
  assert.equal(patch.provider, 'openai');
  assert.equal(patch.voice, 'alloy');
  assert.equal(doesPatchRequireReconnect(patch, state.appliedConfig), true);

  await sync.flushNow();
  assert.equal(sentCalls.length, 2);
  assert.equal(sentCalls[1].opts.expectsReconnect, true);
  assert.equal(sentCalls[1].patch.provider, 'openai');
  assert.equal(sentCalls[1].patch.voice, 'alloy');
  assert.equal(nvsWrites, 0);
});

test('v0.3.0 — Commandes concurrentes, différé pendant conversation et reprise automatique à READY', async () => {
  const base = createDefaultConfig();
  const state = {
    connectionState: 'connected',
    voiceCatalog: cloneConfig(DEFAULT_VOICE_CATALOG),
    voicePreviewPhase: 'idle',
    deviceStatus: { state: 'SPEAKING', audioPlaying: true },
    draftConfig: cloneConfig(base),
    appliedConfig: cloneConfig(base),
    savedConfig: cloneConfig(base),
  };

  let inFlightCount = 0;
  let maxConcurrent = 0;
  const calls = [];

  const fakeSerial = {
    isConnected: () => true,
    async applyConfig(patch) {
      inFlightCount += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlightCount);
      calls.push(cloneConfig(patch));
      await new Promise((r) => setTimeout(r, 35));
      inFlightCount -= 1;
      return { ok: true, data: { accepted: true, async: false, active: { ...state.appliedConfig, ...patch } } };
    },
  };

  const sync = createConfigSyncController({
    serial: fakeSerial,
    getState: () => state,
    onAppliedConfig: (cfg) => { state.appliedConfig = cfg; },
    defaultDebounceMs: 10,
  });

  // 1. Pendant SPEAKING, un changement de voix est différé
  state.draftConfig.voice = 'Puck';
  const res = sync.scheduleApply({ immediate: true });
  assert.equal(res.deferred, true);
  assert.equal(calls.length, 0);

  // 2. Retour à READY -> envoi automatique différé
  state.deviceStatus = { state: 'READY', audioPlaying: false };
  sync.notifyDeviceEvent('status_changed', { state: 'READY' });
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].voice, 'Puck');

  // 3. Modification survenant pendant une requête en vol -> 1 seule requête à la fois puis follow-up
  state.draftConfig.volume = 72;
  const p1 = sync.flushNow();
  state.draftConfig.volume = 84;
  sync.scheduleApply({ debounceMs: 10 });
  await p1;
  await new Promise((r) => setTimeout(r, 150));

  assert.equal(maxConcurrent, 1, 'Une seule opération apply_config en vol à la fois');
  assert.equal(state.appliedConfig.volume, 84);
});

test('v0.3.0 — Récupération après timeout apply_config et conservation stricte du brouillon local', async () => {
  const base = createDefaultConfig();
  const state = {
    connectionState: 'connected',
    voiceCatalog: cloneConfig(DEFAULT_VOICE_CATALOG),
    voicePreviewPhase: 'idle',
    deviceStatus: { state: 'READY', audioPlaying: false },
    draftConfig: { ...cloneConfig(base), provider: 'openai', voice: 'alloy' },
    appliedConfig: cloneConfig(base),
    savedConfig: cloneConfig(base),
  };

  // Scénario A : timeout mais le CoreS3 a bien appliqué la config -> récupération silencieuse réussie
  let getConfigCalls = 0;
  const serialRecovered = {
    isConnected: () => true,
    async applyConfig() {
      const err = new Error('Délai dépassé pour la commande « apply_config ».');
      err.code = 'COMMAND_TIMEOUT';
      throw err;
    },
    async getStatus() {
      return { ok: true, data: { state: 'READY', provider: 'openai', voice: 'alloy' } };
    },
    async getConfig() {
      getConfigCalls += 1;
      return { ok: true, data: { active: cloneConfig(state.draftConfig) } };
    },
  };

  const syncA = createConfigSyncController({
    serial: serialRecovered,
    getState: () => state,
    onAppliedConfig: (cfg) => { state.appliedConfig = cfg; },
  });

  const recA = await syncA.flushNow();
  assert.equal(recA.recovered, true);
  assert.equal(getConfigCalls, 1, 'Une seule passe de vérification (pas de boucle infinie)');
  assert.equal(syncA.getSyncState().phase, 'idle');
  assert.equal(syncA.getSyncState().canRetry, false);
  assert.equal(state.draftConfig.provider, 'openai');

  // Scénario B : timeout et la config distante n'a PAS changé -> brouillon conservé + bouton Réessayer proposé
  state.appliedConfig = cloneConfig(base);
  state.draftConfig = { ...cloneConfig(base), provider: 'openai', voice: 'coral' };

  const serialMismatch = {
    isConnected: () => true,
    async applyConfig() {
      const err = new Error('Délai dépassé pour la commande « apply_config ».');
      err.code = 'COMMAND_TIMEOUT';
      throw err;
    },
    async getStatus() {
      return { ok: true, data: { state: 'READY', provider: 'gemini', voice: 'Kore' } };
    },
    async getConfig() {
      return { ok: true, data: { active: cloneConfig(base) } };
    },
  };

  const syncB = createConfigSyncController({
    serial: serialMismatch,
    getState: () => state,
    onAppliedConfig: (cfg) => { state.appliedConfig = cfg; },
  });

  const recB = await syncB.flushNow();
  assert.equal(recB.ok, false);
  assert.equal(syncB.getSyncState().phase, 'error');
  assert.equal(syncB.getSyncState().canRetry, true);
  assert.equal(state.draftConfig.voice, 'coral', 'Le brouillon local ne doit jamais être écrasé');
});

test('v0.3.0 — Profils personnalisés : création, modification, renommage, suppression, persistance et zéro secret', async () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };

  const pm1 = createProfilesManager({ storage: mockStorage });
  await pm1.loadBuiltInProfiles(null);

  const customCfg = {
    ...createDefaultConfig(),
    profileName: 'Mon spécialiste ESP32',
    role: 'Expert embarqué ESP32-S3',
    voice: 'Fenrir',
    volume: 78,
  };
  pm1.addCustomProfile(customCfg);

  // Mise à jour et renommage
  pm1.updateCustomProfile(0, { ...customCfg, volume: 82 });
  pm1.renameCustomProfile(0, 'Mon expert CoreS3');

  // Persistance après redémarrage (nouvelle instance sur le même storage)
  const pm2 = createProfilesManager({ storage: mockStorage });
  await pm2.loadBuiltInProfiles(null);
  const all = pm2.getAllProfiles();
  assert.equal(all.length, 1);
  assert.equal(all[0].builtIn, false);
  assert.equal(all[0].config.profileName, 'Mon expert CoreS3');
  assert.equal(all[0].config.volume, 82);
  assert.equal(hasSecretFields(all[0].config), false);

  // Suppression
  pm2.deleteCustomProfile(0);
  assert.equal(pm2.getAllProfiles().length, 0);
});

test('v0.3.0 — Validation du manifeste, SHA-256, compatibilité processeur et plages mémoire', async () => {
  const { manifest, fileMap } = await buildValidTestPackage();

  // 1. Paquet valide complet
  const validRes = await verifyPackageFiles(manifest, fileMap);
  assert.equal(validRes.valid, true, validRes.errors.join(', '));
  assert.equal(checkChipCompatibility('ESP32-S3 (QFN56) (revision v0.2)', manifest).compatible, true);
  assert.equal(checkChipCompatibility('ESP32-C3', manifest).compatible, false);

  // 2. Mode update préserve la NVS (sélectionne uniquement firmware)
  const updateFiles = selectFilesForFlashMode(manifest, 'update');
  assert.equal(updateFiles.length, 1);
  assert.equal(updateFiles[0].role, 'firmware');

  // 3. Empreinte SHA-256 corrompue -> rejet explicite
  const tamperedMap = new Map(fileMap);
  tamperedMap.set('firmware.bin', new Uint8Array([0x00, 0x11, 0x22, 0x33, 0x44, 0x55]));
  const tamperedRes = await verifyPackageFiles(manifest, tamperedMap);
  assert.equal(tamperedRes.valid, false);
  assert.ok(tamperedRes.errors.some((e) => /SHA-256/i.test(e)));

  // 4. firmware.bin seul présenté comme installation complète -> rejeté
  const loneFull = {
    ...manifest,
    packageType: 'full',
    files: [manifest.files[3]],
  };
  const loneRes = validateManifestStructure(loneFull);
  assert.equal(loneRes.valid, false);
  assert.ok(loneRes.errors.some((e) => /incomplet/i.test(e)));

  // 5. Chevauchement mémoire -> rejeté
  const overlapCheck = checkMemoryRanges([
    { role: 'bootloader', path: 'bootloader.bin', offset: '0x0000', size: 0x9000 },
    { role: 'partitions', path: 'partitions.bin', offset: '0x8000', size: 0x1000 },
  ]);
  assert.equal(overlapCheck.valid, false);
  assert.ok(overlapCheck.errors.some((e) => /Chevauchement/i.test(e)));

  // 6. Empiètement sur la zone NVS (0x9000..0xe000) -> rejeté
  const nvsOverlap = checkMemoryRanges([
    { role: 'firmware', path: 'firmware.bin', offset: '0x9000', size: 4096 },
  ]);
  assert.equal(nvsOverlap.valid, false);
  assert.ok(nvsOverlap.errors.some((e) => /NVS/i.test(e)));

  // 7. MD5 pur JS vérifié sur vecteur standard RFC 1321 ("abc")
  assert.equal(computeMd5Hex(new TextEncoder().encode('abc')), '900150983cd24fb0d6963f7d28e17f72');
});

test('v0.3.0 — Verrouillage exclusif du port USB et libération garantie après erreur', async () => {
  const owners = [];
  const coordinator = createSerialPortCoordinator({ onOwnerChange: (o) => owners.push(o) });

  let stopCalled = false;
  let cancelSyncCalled = false;
  let releaseCalled = false;

  const fakeSerial = {
    isConnected: () => true,
    async releaseForFlasher() {
      releaseCalled = true;
      return { id: 'mock-port' };
    },
  };

  coordinator.markStudioConnected();
  assert.equal(coordinator.getOwner(), 'studio');

  const releasedPort = await coordinator.acquireForFlasher({
    serialClient: fakeSerial,
    onStopVoice: async () => { stopCalled = true; },
    onCancelSync: () => { cancelSyncCalled = true; },
  });

  assert.equal(releasedPort.id, 'mock-port');
  assert.equal(stopCalled, true);
  assert.equal(cancelSyncCalled, true);
  assert.equal(releaseCalled, true);
  assert.equal(coordinator.isFlashing(), true);
  assert.equal(coordinator.canUseStudio(), false);

  // Refus d'un deuxième flashage simultané
  await assert.rejects(() => coordinator.acquireForFlasher({}), /déjà en cours/i);

  // Libération après fin ou erreur -> retour à idle
  coordinator.releaseFromFlasher();
  assert.equal(coordinator.getOwner(), 'idle');
  assert.equal(coordinator.canUseStudio(), true);
});

test('v0.3.0 — Serveur local : sert esptool-js localement sans CDN et n’expose aucun firmware personnel', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const get = (urlPath) =>
    new Promise((resolve, reject) => {
      http
        .get(`http://127.0.0.1:${port}${urlPath}`, (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode, body }));
        })
        .on('error', reject);
    });

  try {
    const esptoolResp = await get('/vendor/esptool-js/bundle.js');
    assert.equal(esptoolResp.status, 200);
    assert.ok(esptoolResp.body.length > 10000, 'Le bundle local esptool-js doit être servi');

    const officialResp = await get('/api/firmware/official');
    assert.equal(officialResp.status, 200);
    const officialData = JSON.parse(officialResp.body);
    assert.equal(officialData.available, false, 'Aucun firmware officiel fictif ne doit être affiché');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
