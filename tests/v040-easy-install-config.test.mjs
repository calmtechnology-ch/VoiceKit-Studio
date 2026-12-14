import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

import {
  DEFAULT_VOICE_CATALOG,
  cloneConfig,
  configsEqual,
  createDefaultConfig,
} from '../public/js/configuration.js';
import { createConfigSyncController } from '../public/js/configSyncController.js';
import { createDiagnosticsManager, sanitizeLogText } from '../public/js/diagnostics.js';
import {
  compareVersions,
  resolveFirmwareViewCase,
} from '../public/js/firmware/firmwareCatalog.js';
import { createFirmwareReleaseManager } from '../public/js/firmware/firmwareReleaseManager.js';
import { validateManifestStructure } from '../public/js/firmware/firmwareValidator.js';
import {
  canClaimAutonomousReady,
  mapProviderErrorToFrench,
  mapWifiErrorToFrench,
  resolveInitialSetupStep,
  shouldAutoOpenSetupWizard,
} from '../public/js/setup/setupState.js';
import {
  areConfigsBusinessEqual,
  diffConfigsForUser,
} from '../public/js/sync/configComparison.js';
import {
  evaluateConnectionSyncDecision,
  mergeLocalChangesOntoRemote,
} from '../public/js/sync/configMerge.js';

const require = createRequire(import.meta.url);
const { createServer } = require('../server.js');

// ============================================================================
// CONFIGURATION & SYNCHRONISATION (v0.4.0)
// ============================================================================

test('v0.4.0 — Connexion sans modification locale charge automatiquement le CoreS3 sans fenêtre', () => {
  const initial = createDefaultConfig();
  const remote = { ...cloneConfig(initial), assistantName: 'Conteur', profileName: 'Conteur', volume: 80 };

  const decision = evaluateConnectionSyncDecision({
    draftConfig: cloneConfig(initial),
    initialConfig: initial,
    lastSyncedConfig: null,
    remoteActiveConfig: remote,
    userModifiedFields: new Set(),
    setupRequired: false,
  });

  assert.equal(decision.action, 'load_from_device');
  assert.equal(decision.diffs.length, 0);
});

test('v0.4.0 — Comparaison normalisée indépendante de l’ordre des propriétés JSON', () => {
  const a = createDefaultConfig();
  const b = {
    mic: { ...a.mic },
    volume: a.volume,
    systemPrompt: a.systemPrompt,
    voice: a.voice,
    provider: 'GEMINI',
    language: 'fr_ch',
    style: 'NATURAL',
    tone: 'WARM',
    accent: a.accent,
    responseLength: a.responseLength,
    muted: a.muted,
    interaction: a.interaction,
    role: a.role,
    assistantName: a.assistantName,
    profileName: a.profileName,
    schemaVersion: 1,
  };

  assert.equal(areConfigsBusinessEqual(a, b), true);
  assert.equal(configsEqual(a, b), true);

  const decision = evaluateConnectionSyncDecision({
    draftConfig: b,
    initialConfig: createDefaultConfig(),
    remoteActiveConfig: a,
    userModifiedFields: new Set(['volume']),
    setupRequired: false,
  });
  assert.equal(decision.action, 'load_from_device');
});

test('v0.4.0 — Modification annulée (ramenée à la valeur d’origine) ne crée aucun conflit', () => {
  const initial = createDefaultConfig();
  const remote = { ...cloneConfig(initial), volume: 50 };
  // Utilisateur a modifié volume 65 -> 80 -> 65 (ramené à la valeur d'origine)
  const draft = cloneConfig(initial);

  const decision = evaluateConnectionSyncDecision({
    draftConfig: draft,
    initialConfig: initial,
    lastSyncedConfig: null,
    remoteActiveConfig: remote,
    userModifiedFields: new Set(['volume']),
    setupRequired: false,
  });

  assert.equal(decision.action, 'load_from_device');
  assert.equal(decision.effectiveModifiedFields.size, 0);
});

test('v0.4.0 — Préparation volontaire hors connexion : affiche uniquement les différences en français', () => {
  const initial = createDefaultConfig();
  const draft = { ...cloneConfig(initial), volume: 70, provider: 'gemini', voice: 'Kore', profileName: 'Conteur', assistantName: 'Conteur' };
  const remote = { ...cloneConfig(initial), volume: 50, provider: 'openai', voice: 'alloy', profileName: 'Oscar', assistantName: 'Oscar' };

  const decision = evaluateConnectionSyncDecision({
    draftConfig: draft,
    initialConfig: initial,
    remoteActiveConfig: remote,
    userModifiedFields: new Set(['volume', 'profileName', 'assistantName']),
    setupRequired: false,
  });

  assert.equal(decision.action, 'prompt_conflict');
  assert.equal(decision.deviceChanged, false);

  const labels = decision.diffs.map((d) => d.label);
  assert.ok(labels.includes('Assistant'));
  assert.ok(labels.includes('Service IA'));
  assert.ok(labels.includes('Voix'));
  assert.ok(labels.includes('Volume'));
  // Aucun paramètre identique (ex. Langue) ne doit apparaître
  assert.equal(labels.includes('Langue'), false);
  // Aucun nom de propriété JSON brut
  assert.equal(labels.some((l) => /profileName|systemPrompt|maxRecordDurationMs/.test(l)), false);
});

test('v0.4.0 — Fusion contrôlée 3-voies : préserve les réglages CoreS3 non modifiés et la cohérence fournisseur/voix', () => {
  const base = createDefaultConfig();
  // L'utilisateur a modifié UNIQUEMENT le volume sur le PC
  const draft = { ...cloneConfig(base), volume: 75 };
  // Sur le CoreS3, le fournisseur est OpenAI avec la voix alloy
  const remote = { ...cloneConfig(base), provider: 'openai', voice: 'alloy', language: 'en-US', volume: 50 };

  const { mergedConfig } = mergeLocalChangesOntoRemote({
    baseConfig: base,
    draftConfig: draft,
    remoteConfig: remote,
    modifiedFields: new Set(['volume']),
    voiceCatalog: DEFAULT_VOICE_CATALOG,
  });

  assert.equal(mergedConfig.volume, 75, 'La modification utilisateur est appliquée');
  assert.equal(mergedConfig.provider, 'openai', 'Le fournisseur CoreS3 non modifié est préservé');
  assert.equal(mergedConfig.voice, 'alloy', 'La voix CoreS3 non modifiée est préservée');
  assert.equal(mergedConfig.language, 'en-US', 'La langue CoreS3 non modifiée est préservée');

  // Changement de fournisseur sur le PC sans toucher à la voix -> voix adaptée automatiquement
  const draftProv = { ...cloneConfig(base), provider: 'gemini' };
  const mergedProv = mergeLocalChangesOntoRemote({
    baseConfig: base,
    draftConfig: draftProv,
    remoteConfig: remote,
    modifiedFields: new Set(['provider']),
    voiceCatalog: DEFAULT_VOICE_CATALOG,
  });
  assert.equal(mergedProv.mergedConfig.provider, 'gemini');
  assert.equal(mergedProv.mergedConfig.voice, 'Kore');
  assert.equal(mergedProv.voiceAdapted, true);
});

test('v0.4.0 — Détection de changement de CoreS3 et suspension après Annuler', () => {
  const base = createDefaultConfig();
  const draft = { ...cloneConfig(base), volume: 85 };
  const remote = { ...cloneConfig(base), volume: 40 };

  const decision = evaluateConnectionSyncDecision({
    draftConfig: draft,
    initialConfig: base,
    lastSyncedConfig: base,
    lastDeviceId: 'cores3-aaaa11112222',
    currentDeviceId: 'cores3-bbbb33334444',
    remoteActiveConfig: remote,
    userModifiedFields: new Set(['volume']),
    setupRequired: false,
  });

  assert.equal(decision.action, 'prompt_conflict');
  assert.equal(decision.deviceChanged, true);

  // Suspension après Annuler : configSyncController refuse tout envoi automatique
  let calls = 0;
  const sync = createConfigSyncController({
    serial: { async applyConfig() { calls += 1; return { ok: true }; } },
    getState: () => ({
      connectionState: 'connected',
      conflictSuspended: true,
      draftConfig: draft,
      appliedConfig: remote,
      voiceCatalog: DEFAULT_VOICE_CATALOG,
    }),
  });
  const res = sync.scheduleApply({ immediate: true });
  assert.equal(res.scheduled, false);
  assert.equal(res.reason, 'CONFLICT_SUSPENDED');
  assert.equal(calls, 0);
});

// ============================================================================
// IDENTIFIANTS, SÉCURITÉ & FIRMWARE GÉNÉRIQUE (v0.4.0)
// ============================================================================

test('v0.4.0 — Filtrage strict des secrets dans les journaux et diagnostics', () => {
  const fakeGemini = 'AIzaSyFakeTestKey1234567890abcdef';
  const fakeOpenAi = 'sk-proj-FakeTestKey1234567890abcdef';
  const diag = createDiagnosticsManager();
  diag.addLog('info', 'Test', `Clé ${fakeGemini} et Bearer ${fakeOpenAi} et "password":"MonMotDePasseSecret"`);

  const logs = diag.getLogs();
  assert.equal(logs[0].message.includes(fakeGemini), false);
  assert.equal(logs[0].message.includes(fakeOpenAi), false);
  assert.equal(logs[0].message.includes('MonMotDePasseSecret'), false);

  const report = diag.buildExportReport({ connectionState: 'connected' });
  assert.equal(report.includes(fakeGemini), false);
  assert.equal(report.includes(fakeOpenAi), false);
  assert.equal(report.includes('MonMotDePasseSecret'), false);
  assert.equal(sanitizeLogText('GET /models?key=SecretVal123 HTTP/1.1').includes('SecretVal123'), false);
});

test('v0.4.1 — Environnement générique PlatformIO et paquet générique sans secrets', () => {
  const ini = fs.readFileSync(path.resolve('firmware/platformio.ini'), 'utf8');
  assert.match(ini, /\[env:m5stack-cores3-generic\]/);
  assert.match(ini, /-DVOICEKIT_GENERIC_FIRMWARE=1/);
  assert.match(ini, /-Iinclude-generic/);

  assert.equal(fs.existsSync(path.resolve('firmware/include-generic/secrets.h')), true);

  // Vérification du paquet générique généré s'il existe
  const latestPath = path.resolve('firmware-packages/generic/latest.json');
  assert.equal(fs.existsSync(latestPath), true, 'Le paquet générique v0.4.1 doit être généré');
  const latest = JSON.parse(fs.readFileSync(latestPath, 'utf8'));
  const manifestPath = path.resolve('firmware-packages/generic', latest.packageDir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(latest.firmwareVersion, '0.4.1');
  assert.equal(manifest.firmwareVersion, latest.firmwareVersion);
  assert.equal(manifest.category, 'generic');
  assert.equal(manifest.containsSecrets, false);
  const valid = validateManifestStructure(manifest);
  assert.equal(valid.valid, true, valid.errors.join(' | '));
});

test('v0.4.0 — Serveur local expose /api/firmware/catalog générique et bloque tout accès aux paquets personnels', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const httpGet = (urlPath) =>
    new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path: urlPath }, (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode, body }));
        })
        .on('error', reject);
    });

  try {
    const cat = await httpGet('/api/firmware/catalog');
    assert.equal(cat.status, 200);
    const parsed = JSON.parse(cat.body);
    assert.equal(parsed.available, true);
    assert.equal(parsed.manifest.containsSecrets, false);
    assert.equal(parsed.manifest.category, 'generic');

    const blockedPersonal = await httpGet('/firmware-packages/local/manifest.json');
    assert.equal(blockedPersonal.status, 404);
  } finally {
    server.close();
  }
});

// ============================================================================
// FENÊTRE FIRMWARE & CATALOGUE (v0.4.0)
// ============================================================================

test('v0.4.0 — Comparaison de versions et 5 cas réels de la fenêtre Firmware', async () => {
  assert.equal(compareVersions('0.1.0.2', '0.4.0'), -1);
  assert.equal(compareVersions('0.4.0', '0.4.0'), 0);
  assert.equal(compareVersions('0.5.0', '0.4.0'), 1);
  assert.equal(compareVersions('inconnue', '0.4.0'), null);

  const avail = { firmwareVersion: '0.4.0' };

  // Cas A : À jour
  assert.equal(
    resolveFirmwareViewCase({ connected: true, deviceInfo: { version: '0.4.0' }, availableManifest: avail }).caseId,
    'up_to_date'
  );
  // Cas B : Mise à jour disponible depuis v0.1.0.2
  const upd = resolveFirmwareViewCase({ connected: true, deviceInfo: { version: '0.1.0.2' }, availableManifest: avail });
  assert.equal(upd.caseId, 'update_available');
  assert.equal(upd.isUpgradeFromLegacy, true);
  // Cas C : Première installation (déconnecté)
  assert.equal(
    resolveFirmwareViewCase({ connected: false, deviceInfo: null, availableManifest: avail }).caseId,
    'first_install'
  );
  // Cas D : Version inconnue
  assert.equal(
    resolveFirmwareViewCase({ connected: true, deviceInfo: { version: '' }, availableManifest: avail }).caseId,
    'unknown_version'
  );
  // Cas E : Firmware indisponible
  const unavail = resolveFirmwareViewCase({ connected: true, deviceInfo: { version: '0.4.0' }, availableManifest: null });
  assert.equal(unavail.caseId, 'unavailable');
  assert.equal(unavail.canInstall, false);

  // ReleaseManager ne fabrique jamais de release fictive en cas d'échec réseau
  const rm = createFirmwareReleaseManager({
    fetchFn: async () => ({ ok: false, status: 404 }),
  });
  const res = await rm.checkAvailableFirmware();
  assert.equal(res.available, false);
  assert.equal(res.entry, null);
});

// ============================================================================
// ASSISTANT DE PREMIÈRE CONFIGURATION (v0.4.0)
// ============================================================================

test('v0.4.0 — Assistant 5 étapes : déclenchement, reprise et condition d’autonomie', () => {
  const provCaps = { supportsProvisioning: true };
  const legacyCaps = { supportsProvisioning: false };

  // Ouvre uniquement si provisioning supporté et setupRequired=true
  assert.equal(shouldAutoOpenSetupWizard({ setupRequired: true }, provCaps), true);
  assert.equal(shouldAutoOpenSetupWizard({ setupRequired: false }, provCaps), false);
  assert.equal(shouldAutoOpenSetupWizard({ setupRequired: true }, legacyCaps), false);

  // Reprise intelligente après interruption
  assert.equal(resolveInitialSetupStep({ wifiConfigured: false, geminiKeyAvailable: false, openaiKeyAvailable: false }), 'welcome');
  assert.equal(resolveInitialSetupStep({ wifiConfigured: true, wifiConnected: true, geminiKeyAvailable: false, openaiKeyAvailable: false }), 'provider');
  assert.equal(resolveInitialSetupStep({ wifiConfigured: true, wifiConnected: true, geminiKeyAvailable: true, openaiKeyAvailable: false }), 'personality');

  // Ne jamais annoncer l'autonomie sans sauvegarde confirmée ET identifiants complets
  assert.equal(canClaimAutonomousReady({ setupStatus: { wifiConfigured: true, geminiKeyAvailable: true }, configSaved: false }), false);
  assert.equal(canClaimAutonomousReady({ setupStatus: { wifiConfigured: true, geminiKeyAvailable: false, openaiKeyAvailable: false }, configSaved: true }), false);
  assert.equal(canClaimAutonomousReady({ setupStatus: { wifiConfigured: true, geminiKeyAvailable: true }, configSaved: true }), true);

  // Traductions d'erreurs claires en français
  assert.match(mapWifiErrorToFrench('WIFI_AUTH_FAILED'), /Mot de passe incorrect/i);
  assert.match(mapProviderErrorToFrench('AUTH_REJECTED'), /Authentification refusée/i);
  assert.match(mapProviderErrorToFrench('QUOTA_EXCEEDED'), /Quota/i);

  // Vérification que diffConfigsForUser ne contient jamais de secret
  const diffs = diffConfigsForUser(createDefaultConfig(), { ...createDefaultConfig(), volume: 42 });
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].label, 'Volume');
  assert.equal(diffs[0].pcValue, '65 %');
  assert.equal(diffs[0].deviceValue, '42 %');
});
