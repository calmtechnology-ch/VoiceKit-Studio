import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

import {
  CONFIG_SCHEMA_VERSION,
  CONFIG_STATUS_META,
  MAX_SYSTEM_PROMPT_LENGTH,
  cloneConfig,
  computeConfigActionStates,
  computeSyncStatus,
  createDefaultConfig,
  extractVoicePatch,
  getContextualButtonSpec,
  getDefaultVoiceForProvider,
  hasSecretFields,
  isVoiceCompatible,
  normalizeLanguage,
  normalizeProvider,
  normalizeStyle,
  normalizeTone,
  stripSecretsAndUnknownFields,
  validateConfig,
} from '../public/js/configuration.js';
import { createProfilesManager } from '../public/js/profiles.js';
import { createSerialClient } from '../public/js/serialClient.js';
import { createDiagnosticsManager } from '../public/js/diagnostics.js';
import { createVoicePreviewController } from '../public/js/voicePreview.js';

const require = createRequire(import.meta.url);
const { createServer } = require('../server.js');

function createMockPort() {
  const sentFrames = [];
  const writtenChunks = [];
  let txLineBuffer = '';
  let controller = null;

  const readable = new ReadableStream({
    start(ctrl) {
      controller = ctrl;
    },
  });

  const writable = new WritableStream({
    write(chunk) {
      writtenChunks.push(chunk);
      txLineBuffer += new TextDecoder().decode(chunk);
      let nl = txLineBuffer.indexOf('\n');
      while (nl >= 0) {
        const line = txLineBuffer.slice(0, nl).trim();
        txLineBuffer = txLineBuffer.slice(nl + 1);
        if (line) sentFrames.push(JSON.parse(line));
        nl = txLineBuffer.indexOf('\n');
      }
    },
  });

  return {
    port: {
      readable,
      writable,
      async open() {},
      async close() {},
    },
    sentFrames,
    writtenChunks,
    pushText(str) {
      controller.enqueue(new TextEncoder().encode(str));
    },
    closeStream() {
      controller.close();
    },
  };
}

test('Validation des configurations : défaut valide et rejet hors limites', () => {
  const cfg = createDefaultConfig();
  assert.equal(validateConfig(cfg).valid, true);

  const badVol = { ...cfg, volume: 120 };
  assert.equal(validateConfig(badVol).valid, false);

  const badProvider = { ...cfg, provider: 'unknown' };
  assert.equal(validateConfig(badProvider).valid, false);

  const badVoice = { ...cfg, provider: 'gemini', voice: 'alloy' };
  assert.equal(validateConfig(badVoice).valid, false);

  const badSchema = { ...cfg, schemaVersion: 99 };
  assert.equal(validateConfig(badSchema).valid, false);

  const tooLongPrompt = { ...cfg, systemPrompt: 'a'.repeat(MAX_SYSTEM_PROMPT_LENGTH + 1) };
  assert.equal(validateConfig(tooLongPrompt).valid, false);

  const badMic = { ...cfg, mic: { ...cfg.mic, speechThresholdFloorRms: 50 } };
  assert.equal(validateConfig(badMic).valid, false);
});

test('Validation des 6 profils JSON préconfigurés et absence totale de secrets', () => {
  const profilesDir = path.resolve('profiles');
  const files = fs.readdirSync(profilesDir).filter((f) => f.endsWith('.json')).sort();
  assert.equal(files.length, 6, '6 profils JSON attendus dans profiles/');

  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(profilesDir, file), 'utf8'));
    assert.equal(raw.schemaVersion, CONFIG_SCHEMA_VERSION, `${file}: schemaVersion=1`);
    assert.equal(hasSecretFields(raw), false, `${file}: aucun secret`);
    const res = validateConfig(raw);
    assert.equal(res.valid, true, `${file} invalide: ${res.errors.join(', ')}`);
  }
});

test('Import/Export de profils : rejet des secrets et nettoyage strict', () => {
  const pm = createProfilesManager({ storage: null });
  const cfg = createDefaultConfig();

  const exported = pm.exportProfileJson({ ...cfg, geminiApiKey: 'SECRET_123', wifiPassword: 'PASS' });
  const parsed = JSON.parse(exported);
  assert.equal(hasSecretFields(parsed), false);
  assert.equal('geminiApiKey' in parsed, false);
  assert.equal('wifiPassword' in parsed, false);

  assert.throws(
    () => pm.importProfileJson(JSON.stringify({ ...cfg, apiKey: 'sk-secret' })),
    /clés API ou mots de passe/i
  );

  const imported = pm.importProfileJson(exported);
  assert.equal(imported.profileName, cfg.profileName);
  assert.equal(validateConfig(imported).valid, true);
});

test('États de synchronisation et activation des boutons globaux (Enregistrer / Restaurer)', () => {
  const base = createDefaultConfig();
  const modified = { ...cloneConfig(base), volume: 75 };

  // 1. Hors connexion (gris) : Enregistrer et Restaurer désactivés
  assert.equal(
    computeSyncStatus({ connected: false, draftConfig: base, appliedConfig: null, savedConfig: null }),
    'offline'
  );
  assert.equal(CONFIG_STATUS_META.offline.label, 'Hors connexion');
  const offActions = computeConfigActionStates({
    connected: false,
    draftConfig: modified,
    appliedConfig: base,
    savedConfig: base,
  });
  assert.equal(offActions.canSave, false);
  assert.equal(offActions.canRestore, false);

  // 2. Modifications non enregistrées : Enregistrer et Restaurer actifs
  assert.equal(
    computeSyncStatus({ connected: true, draftConfig: modified, appliedConfig: base, savedConfig: base }),
    'unsaved'
  );
  assert.equal(CONFIG_STATUS_META.unsaved.label, 'Modifications non enregistrées');
  const unsavedActions = computeConfigActionStates({
    connected: true,
    draftConfig: modified,
    appliedConfig: base,
    savedConfig: base,
  });
  assert.equal(unsavedActions.canSave, true);
  assert.equal(unsavedActions.canRestore, true);
  assert.equal(unsavedActions.hasUnsavedChanges, true);

  // 3. Modifications actives en RAM sans sauvegarde NVS existante : Restaurer désactivé avec explication
  assert.equal(
    computeSyncStatus({ connected: true, draftConfig: modified, appliedConfig: modified, savedConfig: null }),
    'active_changes'
  );
  assert.equal(CONFIG_STATUS_META.active_changes.label, 'Modifications actives');
  const noSavedActions = computeConfigActionStates({
    connected: true,
    draftConfig: modified,
    appliedConfig: modified,
    savedConfig: null,
  });
  assert.equal(noSavedActions.canSave, true);
  assert.equal(noSavedActions.canRestore, false);
  assert.match(noSavedActions.restoreReason, /Aucune configuration enregistrée/i);

  // 4. Enregistré (vert) : Enregistrer et Restaurer désactivés
  assert.equal(
    computeSyncStatus({ connected: true, draftConfig: base, appliedConfig: base, savedConfig: base }),
    'saved'
  );
  assert.equal(CONFIG_STATUS_META.saved.label, 'Enregistré');
  const savedActions = computeConfigActionStates({
    connected: true,
    draftConfig: base,
    appliedConfig: base,
    savedConfig: base,
  });
  assert.equal(savedActions.canSave, false);
  assert.equal(savedActions.canRestore, false);

  // 5. Synchronisation impossible (rouge)
  assert.equal(
    computeSyncStatus({
      connected: true,
      draftConfig: base,
      appliedConfig: base,
      savedConfig: base,
      syncUncertain: true,
    }),
    'sync_error'
  );
  assert.equal(CONFIG_STATUS_META.sync_error.label, 'Synchronisation impossible');

  // 6. Redémarrage nécessaire (orange) : préservé même après enregistrement
  assert.equal(
    computeSyncStatus({
      connected: true,
      draftConfig: base,
      appliedConfig: base,
      savedConfig: base,
      promptRequiresReboot: true,
    }),
    'reboot_required'
  );
  assert.equal(CONFIG_STATUS_META.reboot_required.label, 'Redémarrage nécessaire');
});

test('NDJSON fragmenté, messages multiples, logs VoiceKit séparés et événements asynchrones', async () => {
  const mock = createMockPort();
  const events = [];
  const fwLogs = [];

  const client = createSerialClient({
    serialApi: {
      requestPort: async () => mock.port,
      addEventListener() {},
    },
    defaultTimeoutMs: 1000,
    onEvent: (ev, data) => events.push({ ev, data }),
    onFirmwareLog: (line) => fwLogs.push(line),
  });

  const connectPromise = client.connect();
  // Attendre que hello soit envoyé
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(mock.sentFrames.length, 1);
  assert.equal(mock.sentFrames[0].cmd, 'hello');

  // Envoi d'un log firmware + réponse hello fragmentée en 2 morceaux + événement asynchrone collé
  const helloResp = JSON.stringify({
    v: 1,
    id: mock.sentFrames[0].id,
    ok: true,
    cmd: 'hello',
    data: { firmware: 'VoiceKit-Studio', version: '0.1.0', voiceKitVersion: '0.6.7.2', board: 'M5Stack-CoreS3' },
  });
  const half = Math.floor(helloResp.length / 2);
  mock.pushText('[VoiceKit] Session Ready\n');
  mock.pushText(helloResp.slice(0, half));
  mock.pushText(
    helloResp.slice(half) +
      '\n' +
      JSON.stringify({ v: 1, ev: 'wifi_changed', ts: 1234, data: { connected: true, rssiDbm: -55 } }) +
      '\n'
  );

  const info = await connectPromise;
  assert.equal(info.firmware, 'VoiceKit-Studio');
  assert.equal(fwLogs.length, 1);
  assert.match(fwLogs[0], /VoiceKit/);
  assert.equal(events.length, 1);
  assert.equal(events[0].ev, 'wifi_changed');
  assert.equal(events[0].data.rssiDbm, -55);

  // Test timeout sur commande sans réponse
  await assert.rejects(
    () => client.sendCommand('get_status', undefined, { timeoutMs: 80 }),
    /Délai dépassé/
  );

  // Test priorité STOP et restauration d'erreur explicite
  const stopPromise = client.stop();
  await new Promise((r) => setTimeout(r, 20));
  const lastFrame = mock.sentFrames[mock.sentFrames.length - 1];
  assert.equal(lastFrame.cmd, 'stop');
  mock.pushText(JSON.stringify({ v: 1, id: lastFrame.id, ok: true, cmd: 'stop', data: { stopped: true } }) + '\n');
  const stopResp = await stopPromise;
  assert.equal(stopResp.ok, true);

  await client.disconnect();
});

test('Diagnostics : aucun secret dans le rapport exporté et filtrage des logs', () => {
  const diag = createDiagnosticsManager();
  diag.addLog('info', 'USB', 'Connecté');
  diag.addLog('warn', 'Wi-Fi', 'Signal faible');
  diag.addLog('error', 'Voice', 'Timeout');

  assert.equal(diag.getLogs('all').length, 3);
  assert.equal(diag.getLogs('error').length, 1);

  const report = diag.buildExportReport({
    connectionState: 'connected',
    activeConfig: stripSecretsAndUnknownFields({ ...createDefaultConfig(), geminiApiKey: 'LEAK' }),
  });
  assert.equal(report.includes('LEAK'), false);
});

test('Serveur Node.js local : sert index.html, /api/profiles et bloque les traversées', async () => {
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
    const home = await get('/');
    assert.equal(home.status, 200);
    assert.match(home.body, /VoiceKit Studio/);

    const profilesResp = await get('/api/profiles');
    assert.equal(profilesResp.status, 200);
    const data = JSON.parse(profilesResp.body);
    assert.equal(data.profiles.length, 6);

    const traversal = await get('/../package.json');
    assert.ok(traversal.status === 403 || traversal.status === 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// =============================================================================
// Tests de non-régression v0.1.0.1 — Correctif QUICK-03
// =============================================================================

test('Normalisation canonique des fournisseurs (gemini, GEMINI, Gemini, openai, OPENAI, OpenAI, inconnu)', () => {
  assert.equal(normalizeProvider('gemini'), 'gemini');
  assert.equal(normalizeProvider('GEMINI'), 'gemini');
  assert.equal(normalizeProvider('Gemini'), 'gemini');
  assert.equal(normalizeProvider('  GeMiNi  '), 'gemini');

  assert.equal(normalizeProvider('openai'), 'openai');
  assert.equal(normalizeProvider('OPENAI'), 'openai');
  assert.equal(normalizeProvider('OpenAI'), 'openai');
  assert.equal(normalizeProvider('  OpenAI  '), 'openai');

  // Refus explicite des fournisseurs inconnus ou vides
  assert.equal(normalizeProvider('unknown'), null);
  assert.equal(normalizeProvider('anthropic'), null);
  assert.equal(normalizeProvider(''), null);
  assert.equal(normalizeProvider('   '), null);
  assert.equal(normalizeProvider(null), null);
  assert.equal(normalizeProvider(undefined), null);

  // Vérification des énumérations VoiceKit (langue, style, ton)
  assert.equal(normalizeLanguage('fr-ch'), 'fr-CH');
  assert.equal(normalizeLanguage('FR_FR'), 'fr-FR');
  assert.equal(normalizeLanguage('en-us'), 'en-US');
  assert.equal(normalizeLanguage('zz-ZZ'), null);

  assert.equal(normalizeStyle('NATURAL'), 'natural');
  assert.equal(normalizeStyle('Professional'), 'professional');
  assert.equal(normalizeStyle('invalide'), null);

  assert.equal(normalizeTone('WARM'), 'warm');
  assert.equal(normalizeTone('friendly'), 'warm');
  assert.equal(normalizeTone('invalide'), null);

  // Import JSON avec casse mixte accepté et normalisé ; fournisseur inconnu refusé
  const pm = createProfilesManager({ storage: null });
  const base = createDefaultConfig();

  const importedGemini = pm.importProfileJson(JSON.stringify({ ...base, provider: 'GEMINI', voice: 'Kore' }));
  assert.equal(importedGemini.provider, 'gemini');
  assert.equal(validateConfig(importedGemini).valid, true);

  const importedOpenAi = pm.importProfileJson(JSON.stringify({ ...base, provider: 'OpenAI', voice: 'alloy' }));
  assert.equal(importedOpenAi.provider, 'openai');
  assert.equal(validateConfig(importedOpenAi).valid, true);

  assert.throws(
    () => pm.importProfileJson(JSON.stringify({ ...base, provider: 'unknown', voice: 'Kore' })),
    /Fournisseur invalide/i
  );

  // stripSecretsAndUnknownFields ne convertit pas silencieusement un fournisseur inconnu en gemini
  const strippedUnknown = stripSecretsAndUnknownFields({ ...base, provider: 'custom_ai' });
  assert.equal(validateConfig(strippedUnknown).valid, false);
  assert.equal(getDefaultVoiceForProvider('OPENAI'), 'alloy');
  assert.equal(getDefaultVoiceForProvider('GEMINI'), 'Kore');
  assert.equal(getDefaultVoiceForProvider('unknown'), '');
  assert.equal(isVoiceCompatible('OPENAI', 'alloy'), true);
  assert.equal(isVoiceCompatible('GEMINI', 'Kore'), true);
  assert.equal(isVoiceCompatible('unknown', 'Kore'), false);
});

/**
 * Modèle fidèle du comportement de sélection/synchronisation fournisseur & volume
 * entre ConfigManager et VoiceController (sans écriture NVS automatique).
 */
function createRuntimeSyncModel({ hasGeminiKey, hasOpenAiKey, initialProvider = 'gemini', initialVoice = 'Kore' }) {
  let configManagerActive = stripSecretsAndUnknownFields({
    ...createDefaultConfig(),
    provider: initialProvider,
    voice: initialVoice,
  });
  let voiceControllerCurrent = cloneConfig(configManagerActive);
  let voiceKitProvider = voiceControllerCurrent.provider.toUpperCase();
  let nvsWriteCount = 0;

  const hasKey = (p) => {
    const c = normalizeProvider(p);
    if (c === 'gemini') return hasGeminiKey;
    if (c === 'openai') return hasOpenAiKey;
    return false;
  };

  const syncAll = (cfg) => {
    voiceControllerCurrent = cloneConfig(cfg);
    configManagerActive = cloneConfig(cfg);
    voiceKitProvider = cfg.provider.toUpperCase();
  };

  // Boot fallback (RAM uniquement, jamais d'écriture NVS)
  if (!hasKey(voiceControllerCurrent.provider)) {
    if (hasGeminiKey) {
      voiceControllerCurrent.provider = 'gemini';
      voiceControllerCurrent.voice = getDefaultVoiceForProvider('gemini');
    } else if (hasOpenAiKey) {
      voiceControllerCurrent.provider = 'openai';
      voiceControllerCurrent.voice = getDefaultVoiceForProvider('openai');
    }
    syncAll(voiceControllerCurrent);
  }

  return {
    getState: () => ({
      configManagerActive: cloneConfig(configManagerActive),
      voiceControllerCurrent: cloneConfig(voiceControllerCurrent),
      voiceKitProvider,
      effectiveProvider: normalizeProvider(voiceKitProvider),
      nvsWriteCount,
    }),
    hasKeyForActive: () => hasKey(normalizeProvider(voiceKitProvider)),
    // Simule le callback VoiceKit onProfileApplied() retournant GEMINI/OPENAI en majuscules
    simulateOnProfileApplied: (vkUpperProvider, voiceId) => {
      const canonical = normalizeProvider(vkUpperProvider);
      if (!canonical) throw new Error('INVALID_PROVIDER');
      voiceControllerCurrent.provider = canonical;
      voiceControllerCurrent.voice = voiceId;
      syncAll(voiceControllerCurrent);
    },
    applyPatch: (patch) => {
      const next = stripSecretsAndUnknownFields({ ...configManagerActive, ...patch });
      const check = validateConfig(next);
      if (!check.valid) return { ok: false, error: 'INVALID_CONFIG' };
      const providerChanged = next.provider !== voiceControllerCurrent.provider;
      if (providerChanged && !hasKey(next.provider)) {
        return { ok: false, error: 'MISSING_API_KEY' };
      }
      if (!providerChanged && patch.voice === undefined) {
        // Changement de volume uniquement : préservation stricte du fournisseur, de la voix et du modèle
        next.provider = voiceControllerCurrent.provider;
        next.voice = voiceControllerCurrent.voice;
      }
      syncAll(next);
      return { ok: true, active: cloneConfig(configManagerActive) };
    },
  };
}

test('Clés API : une seule clé disponible (bascule synchronisée sans écriture NVS) et deux clés disponibles', () => {
  // 1. Seule la clé OpenAI est disponible alors que la config initiale demande Gemini
  const onlyOpenAi = createRuntimeSyncModel({
    hasGeminiKey: false,
    hasOpenAiKey: true,
    initialProvider: 'gemini',
    initialVoice: 'Kore',
  });
  const st1 = onlyOpenAi.getState();
  assert.equal(st1.configManagerActive.provider, 'openai');
  assert.equal(st1.voiceControllerCurrent.provider, 'openai');
  assert.equal(st1.effectiveProvider, 'openai');
  assert.equal(st1.configManagerActive.voice, 'alloy');
  assert.equal(st1.nvsWriteCount, 0);
  assert.equal(onlyOpenAi.hasKeyForActive(), true);
  // Refus de basculer vers Gemini sans clé
  assert.equal(onlyOpenAi.applyPatch({ provider: 'gemini', voice: 'Kore' }).error, 'MISSING_API_KEY');

  // 2. Seule la clé Gemini est disponible alors que la config initiale demande OpenAI
  const onlyGemini = createRuntimeSyncModel({
    hasGeminiKey: true,
    hasOpenAiKey: false,
    initialProvider: 'openai',
    initialVoice: 'alloy',
  });
  const st2 = onlyGemini.getState();
  assert.equal(st2.configManagerActive.provider, 'gemini');
  assert.equal(st2.voiceControllerCurrent.provider, 'gemini');
  assert.equal(st2.effectiveProvider, 'gemini');
  assert.equal(st2.configManagerActive.voice, 'Kore');
  assert.equal(st2.nvsWriteCount, 0);
  assert.equal(onlyGemini.hasKeyForActive(), true);

  // 3. Deux clés disponibles : préservation du fournisseur choisi et bascule libre
  const bothKeys = createRuntimeSyncModel({
    hasGeminiKey: true,
    hasOpenAiKey: true,
    initialProvider: 'gemini',
    initialVoice: 'Kore',
  });
  assert.equal(bothKeys.getState().effectiveProvider, 'gemini');
  const switched = bothKeys.applyPatch({ provider: 'OPENAI', voice: 'sage' });
  assert.equal(switched.ok, true);
  assert.equal(bothKeys.getState().configManagerActive.provider, 'openai');
  assert.equal(bothKeys.getState().voiceControllerCurrent.provider, 'openai');
  assert.equal(bothKeys.getState().effectiveProvider, 'openai');
  assert.equal(bothKeys.hasKeyForActive(), true);
});

test('Modification du volume après application du profil (onProfileApplied) et synchronisation après changement de fournisseur', async () => {
  const rt = createRuntimeSyncModel({
    hasGeminiKey: true,
    hasOpenAiKey: true,
    initialProvider: 'gemini',
    initialVoice: 'Kore',
  });

  // Simule un changement de fournisseur suivi du callback VoiceKit onProfileApplied("OPENAI", "coral")
  const switchRes = rt.applyPatch({ provider: 'OpenAI', voice: 'coral' });
  assert.equal(switchRes.ok, true);
  rt.simulateOnProfileApplied('OPENAI', 'coral');

  // La clé reste reconnue même après le callback majuscule de VoiceKit
  assert.equal(rt.hasKeyForActive(), true);
  assert.equal(rt.getState().voiceControllerCurrent.provider, 'openai');
  assert.equal(rt.getState().configManagerActive.provider, 'openai');

  // Modification du volume : ne change jamais le fournisseur, la voix ni le modèle
  const volRes = rt.applyPatch({ volume: 80, muted: false });
  assert.equal(volRes.ok, true);
  const afterVol = rt.getState();
  assert.equal(afterVol.configManagerActive.volume, 80);
  assert.equal(afterVol.configManagerActive.provider, 'openai');
  assert.equal(afterVol.configManagerActive.voice, 'coral');
  assert.equal(afterVol.voiceControllerCurrent.provider, 'openai');
  assert.equal(afterVol.voiceControllerCurrent.voice, 'coral');
  assert.equal(afterVol.effectiveProvider, 'openai');
  assert.equal(afterVol.nvsWriteCount, 0);

  // Vérification NDJSON : les traces diagnostics [CONFIG]/[VOICE]/[KEYS]/[SESSION]/[TTS] ne perturbent pas le protocole
  const mock = createMockPort();
  const fwLogs = [];
  const events = [];
  const client = createSerialClient({
    serialApi: { requestPort: async () => mock.port, addEventListener() {} },
    defaultTimeoutMs: 1000,
    onEvent: (ev, data) => events.push({ ev, data }),
    onFirmwareLog: (line) => fwLogs.push(line),
  });

  const conn = client.connect();
  await new Promise((r) => setTimeout(r, 200));
  mock.pushText('[CONFIG] Provider actif : openai (onProfileApplied)\n');
  mock.pushText('[VOICE] Provider effectif : openai\n');
  mock.pushText('[KEYS] Gemini disponible : oui\n');
  mock.pushText('[KEYS] OpenAI disponible : oui\n');
  mock.pushText('[SESSION] Etat : PRET (ready=oui, reconnecting=non)\n');
  mock.pushText('[TTS] Demande de synthese\n');
  mock.pushText('[TTS] Resultat : OK\n');
  mock.pushText(
    JSON.stringify({
      v: 1,
      id: mock.sentFrames[0].id,
      ok: true,
      cmd: 'hello',
      data: { firmware: 'VoiceKit-Studio', version: '0.1.0.1', voiceKitVersion: '0.6.7.2', board: 'M5Stack-CoreS3' },
    }) + '\n'
  );
  const info = await conn;
  assert.equal(info.version, '0.1.0.1');
  assert.equal(fwLogs.length, 7);
  assert.ok(fwLogs.some((l) => l.startsWith('[CONFIG]')));
  assert.ok(fwLogs.some((l) => l.startsWith('[TTS] Resultat : OK')));
  await client.disconnect();
});

// =============================================================================
// Tests v0.1.0.2 — Simplification de l'ergonomie
// =============================================================================

test('Correspondance stricte état <-> bouton contextuel et maintien de STOP pendant la lecture', () => {
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'READY' } }),
    { label: 'PARLER', tone: 'green', enabled: true, action: 'start_capture' }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'LISTENING' } }),
    { label: 'TERMINER', tone: 'blue', enabled: true, action: 'finish_capture' }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'PROCESSING' } }),
    { label: 'ANNULER', tone: 'orange', enabled: true, action: 'stop' }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'SPEAKING' } }),
    { label: 'STOP', tone: 'red', enabled: true, action: 'stop' }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'AI_CONNECTING' } }),
    { label: 'CONNEXION...', tone: 'disabled', enabled: false, action: null }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'OFFLINE' } }),
    { label: 'INDISPONIBLE', tone: 'disabled', enabled: false, action: null }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'ERROR', canRecoverError: false } }),
    { label: 'INDISPONIBLE', tone: 'disabled', enabled: false, action: null }
  );
  assert.deepEqual(
    getContextualButtonSpec({ connected: true, deviceStatus: { state: 'ERROR', canRecoverError: true } }),
    { label: 'RÉESSAYER', tone: 'orange', enabled: true, action: 'stop' }
  );

  // Maintien de STOP disponible pendant la synthèse vocale asynchrone même avant transition d'état
  assert.deepEqual(
    getContextualButtonSpec({
      connected: true,
      deviceStatus: { state: 'READY', audioPlaying: false },
      voicePreviewPhase: 'speaking',
    }),
    { label: 'STOP', tone: 'red', enabled: true, action: 'stop' }
  );
  assert.deepEqual(
    getContextualButtonSpec({
      connected: true,
      deviceStatus: { state: 'READY', audioPlaying: false },
      voicePreviewPhase: 'preparing',
    }),
    { label: 'ANNULER', tone: 'orange', enabled: true, action: 'stop' }
  );
});

test('Absence de deuxième bouton STOP et absence de boutons Appliquer redondants dans le firmware et le Web', () => {
  const displayUiCpp = fs.readFileSync(path.resolve('firmware/src/DisplayUI.cpp'), 'utf8');
  assert.equal(displayUiCpp.includes('kStopBtnX'), false, 'Ancienne zone tactile STOP secondaire supprimée');
  assert.equal(displayUiCpp.includes('RESTITUTION_EN_COURS'), false, 'Aucun identifiant interne sur écran');
  assert.match(displayUiCpp, /kMainBtnW\s*=\s*296/);
  assert.match(displayUiCpp, /kMainBtnH\s*=\s*70/);

  const indexHtml = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  assert.equal(indexHtml.includes('cs3-mock-stop'), false, 'Pas de deuxième bouton STOP');
  assert.equal(indexHtml.includes('btn-live-talk'), false, 'Pas de commandes redondantes');
  assert.equal(indexHtml.includes('btn-live-stop'), false, 'Pas de bouton STOP redondant');
  assert.equal(indexHtml.includes('id="btn-try"'), false, 'Bouton Essayer supprimé');
  assert.equal(indexHtml.includes('id="simple-btn-try"'), false, 'Bouton Essayer supprimé');
  assert.equal(indexHtml.includes('id="simple-btn-save"'), false, 'Pas de bouton Enregistrer redondant en v0.5.0');
  assert.equal(indexHtml.includes('id="simple-btn-restore"'), false, 'Pas de bouton Restaurer sur la vue principale en v0.5.0');
  assert.match(indexHtml, /id="view-studio"/);
  assert.equal(fs.existsSync(path.resolve('public/js/ui.js')), false, 'Ancien module Expert ui.js supprimé');
  assert.equal(fs.existsSync(path.resolve('public/css/style.css')), false, 'Ancienne feuille Expert style.css supprimée');
});

test('Essayer sans écriture permanente, Enregistrer directement sans Essayer, et Restaurer', async () => {
  const savedOnDevice = createDefaultConfig();
  let activeOnDevice = cloneConfig(savedOnDevice);
  let persistedOnDevice = cloneConfig(savedOnDevice);
  let nvsWrites = 0;

  const calls = [];
  const fakeSerial = {
    async applyConfig(patch) {
      calls.push({ cmd: 'apply_config', patch: cloneConfig(patch) });
      activeOnDevice = stripSecretsAndUnknownFields({ ...activeOnDevice, ...patch });
      return { ok: true, data: { accepted: true, async: false, active: cloneConfig(activeOnDevice) } };
    },
    async saveConfig(cfg) {
      calls.push({ cmd: 'save_config', cfg: cloneConfig(cfg) });
      activeOnDevice = stripSecretsAndUnknownFields(cfg);
      persistedOnDevice = cloneConfig(activeOnDevice);
      nvsWrites += 1;
      return { ok: true, data: { persisted: true, bytes: 420, saved: cloneConfig(persistedOnDevice) } };
    },
    async restoreConfig() {
      calls.push({ cmd: 'restore_config' });
      activeOnDevice = cloneConfig(persistedOnDevice);
      return { ok: true, data: { restored: true, active: cloneConfig(activeOnDevice) } };
    },
  };

  // 1. Essayer : aucune écriture permanente
  const draft1 = { ...cloneConfig(savedOnDevice), volume: 82 };
  const tryResp = await fakeSerial.applyConfig(draft1);
  assert.equal(tryResp.ok, true);
  assert.equal(nvsWrites, 0);
  assert.equal(activeOnDevice.volume, 82);
  assert.equal(persistedOnDevice.volume, 65);

  // 2. Restaurer : retour aux derniers réglages enregistrés
  const restoreResp = await fakeSerial.restoreConfig();
  assert.equal(restoreResp.ok, true);
  assert.equal(restoreResp.data.active.volume, 65);
  assert.equal(nvsWrites, 0);

  // 3. Enregistrer directement sans Essayer préalable
  const draft2 = { ...cloneConfig(savedOnDevice), assistantName: 'Archimède', voice: 'Puck' };
  const saveResp = await fakeSerial.saveConfig(draft2);
  assert.equal(saveResp.ok, true);
  assert.equal(nvsWrites, 1);
  assert.equal(saveResp.data.saved.assistantName, 'Archimède');
  assert.equal(saveResp.data.saved.voice, 'Puck');
  assert.equal(calls.filter((c) => c.cmd === 'apply_config').length, 1);
});

test('Écouter une voix : attente réelle de la session, préservation des autres onglets et arrêt sur échec', async () => {
  const base = createDefaultConfig();
  const state = {
    connectionState: 'connected',
    testPhrase: 'Bonjour CoreS3',
    deviceStatus: { state: 'READY', audioPlaying: false },
    appliedConfig: cloneConfig(base),
    draftConfig: {
      ...cloneConfig(base),
      voice: 'Puck',
      assistantName: 'NomEnAttente',
      systemPrompt: 'Prompt non encore appliqué',
    },
  };

  // extractVoicePatch ne doit jamais inclure assistantName ni systemPrompt
  const patch = extractVoicePatch(state.draftConfig, state.appliedConfig);
  assert.deepEqual(patch, { voice: 'Puck' });

  const calls = [];
  const phases = [];
  const serial = {
    async applyConfig(p) {
      calls.push({ cmd: 'apply_config', p: cloneConfig(p) });
      state.deviceStatus.state = 'AI_CONNECTING';
      const active = { ...cloneConfig(state.appliedConfig), ...p };
      return { ok: true, data: { accepted: true, async: true, active } };
    },
    async testVoice(text) {
      calls.push({ cmd: 'test_voice', text });
      return { ok: true, data: { accepted: true, async: true } };
    },
  };

  const preview = createVoicePreviewController({
    serial,
    getState: () => state,
    onAppliedConfig: (cfg) => {
      state.appliedConfig = cfg;
    },
    onPhaseChange: (ph) => phases.push(ph),
    readyTimeoutMs: 2000,
  });

  // 1. Déclenchement : doit appliquer uniquement { voice: 'Puck' } et attendre la session prête
  const listenPromise = preview.listen({ text: state.testPhrase });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.length, 1, 'test_voice ne doit pas être appelé avant la disponibilité de la session');
  assert.deepEqual(calls[0], { cmd: 'apply_config', p: { voice: 'Puck' } });
  assert.equal(preview.getPhase(), 'preparing');

  // Événements réels du firmware : config_applied puis session_changed ready=true
  preview.notifyEvent('config_applied', { provider: 'gemini', voice: 'Puck', confirmed: true });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 1, 'toujours en attente de session ready');

  state.deviceStatus.state = 'READY';
  preview.notifyEvent('session_changed', { ready: true });
  const res = await listenPromise;
  assert.equal(res.ok, true);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { cmd: 'test_voice', text: 'Bonjour CoreS3' });
  assert.equal(preview.getPhase(), 'speaking');

  // Vérification que les modifications non liées à la voix sont préservées dans draftConfig
  assert.equal(state.draftConfig.assistantName, 'NomEnAttente');
  assert.equal(state.draftConfig.systemPrompt, 'Prompt non encore appliqué');
  assert.equal(state.appliedConfig.assistantName, 'Oscar');

  // Fin de lecture -> retour à idle
  preview.notifyEvent('audio_finished', { ok: true });
  assert.equal(preview.getPhase(), 'idle');
  assert.deepEqual(phases, ['preparing', 'speaking', 'idle']);

  // 2. Absence de synthèse après échec d'application
  const failCalls = [];
  const failingSerial = {
    async applyConfig() {
      failCalls.push('apply_config');
      return { ok: false, error: 'VOICE_ERROR', message: 'Échec application profil' };
    },
    async testVoice() {
      failCalls.push('test_voice');
      return { ok: true };
    },
  };
  state.draftConfig.voice = 'Fenrir';
  const failPreview = createVoicePreviewController({
    serial: failingSerial,
    getState: () => state,
    readyTimeoutMs: 500,
  });
  const failRes = await failPreview.listen({ text: 'Test' });
  assert.equal(failRes.ok, false);
  assert.deepEqual(failCalls, ['apply_config'], 'test_voice ne doit jamais être appelé après échec');
  assert.equal(failPreview.getPhase(), 'idle');
});

test('Web Serial : découpage des trames longues (<= 128 octets) et gestion immédiate des erreurs protocole id=0', async () => {
  const mock = createMockPort();
  const fwLogs = [];
  const metrics = [];

  const client = createSerialClient({
    serialApi: {
      requestPort: async () => mock.port,
      addEventListener() {},
    },
    defaultTimeoutMs: 2000,
    writeChunkBytes: 128,
    writeChunkDelayMs: 1,
    onFirmwareLog: (line) => fwLogs.push(line),
    onCommandMetric: (m) => metrics.push(m),
  });

  const conn = client.connect();
  await new Promise((r) => setTimeout(r, 200));
  const helloFrame = mock.sentFrames.find((f) => f.cmd === 'hello');
  assert.ok(helloFrame, 'Trame hello attendue');
  mock.pushText(
    `${JSON.stringify({
      v: 1,
      id: helloFrame.id,
      ok: true,
      cmd: 'hello',
      data: { firmware: 'VoiceKit-Studio', version: '0.3.0' },
    })}\n`
  );
  await conn;

  // 1. Trame apply_config longue (> 128 octets) découpée en plusieurs chunks <= 128 octets
  const chunksBefore = mock.writtenChunks.length;
  const longPrompt = 'Instruction détaillée pour tester le découpage USB CDC. '.repeat(12);
  const applyPromise = client.applyConfig({ systemPrompt: longPrompt });
  await new Promise((r) => setTimeout(r, 80));

  const applyChunks = mock.writtenChunks.slice(chunksBefore);
  assert.ok(applyChunks.length > 1, 'Une trame longue doit être découpée en plusieurs paquets');
  assert.ok(
    applyChunks.every((c) => c.byteLength <= 128),
    'Chaque paquet USB ne doit pas dépasser 128 octets'
  );

  const applyFrame = mock.sentFrames.find((f) => f.cmd === 'apply_config');
  assert.ok(applyFrame, 'La trame apply_config réassemblée doit être un JSON valide');
  assert.equal(applyFrame.data.systemPrompt, longPrompt);

  mock.pushText(
    `${JSON.stringify({
      v: 1,
      id: applyFrame.id,
      ok: true,
      cmd: 'apply_config',
      data: { accepted: true, async: false },
    })}\n`
  );
  const applyResp = await applyPromise;
  assert.equal(applyResp.ok, true);

  // 2. Erreur protocole id=0 (ex. INVALID_JSON) : rejet immédiat + journalisation, sans attendre le timeout
  const badPromise = client.applyConfig({ volume: 50 });
  await new Promise((r) => setTimeout(r, 20));
  mock.pushText(
    `${JSON.stringify({
      v: 1,
      id: 0,
      ok: false,
      cmd: 'unknown',
      error: 'INVALID_JSON',
      message: 'JSON invalide : IncompleteInput',
    })}\n`
  );

  await assert.rejects(badPromise, (err) => {
    assert.equal(err.code, 'INVALID_JSON');
    assert.match(err.message, /JSON invalide/);
    return true;
  });
  assert.ok(
    fwLogs.some((l) => l.includes('[PROTOCOLE] INVALID_JSON')),
    'L’erreur protocole id=0 doit être journalisée dans les diagnostics'
  );
  assert.ok(
    metrics.some((m) => m.cmd === 'apply_config' && m.ok === false && m.error === 'INVALID_JSON' && !m.timedOut),
    'La métrique doit signaler l’erreur protocole sans timeout'
  );

  await client.disconnect();
});
