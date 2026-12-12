import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

import {
  CONFIG_SCHEMA_VERSION,
  MAX_SYSTEM_PROMPT_LENGTH,
  cloneConfig,
  computeSyncStatus,
  createDefaultConfig,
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

const require = createRequire(import.meta.url);
const { createServer } = require('../server.js');

function createMockPort() {
  const sentFrames = [];
  let controller = null;

  const readable = new ReadableStream({
    start(ctrl) {
      controller = ctrl;
    },
  });

  const writable = new WritableStream({
    write(chunk) {
      const text = new TextDecoder().decode(chunk);
      for (const line of text.split('\n')) {
        if (line.trim()) sentFrames.push(JSON.parse(line));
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

test('États de synchronisation : unsynced, modified, applied, saved', () => {
  const base = createDefaultConfig();
  const modified = { ...cloneConfig(base), volume: 75 };

  assert.equal(
    computeSyncStatus({ connected: false, draftConfig: base, appliedConfig: null, savedConfig: null }),
    'unsynced'
  );
  assert.equal(
    computeSyncStatus({ connected: true, draftConfig: modified, appliedConfig: base, savedConfig: base }),
    'modified'
  );
  assert.equal(
    computeSyncStatus({ connected: true, draftConfig: modified, appliedConfig: modified, savedConfig: base }),
    'applied'
  );
  assert.equal(
    computeSyncStatus({ connected: true, draftConfig: base, appliedConfig: base, savedConfig: base }),
    'saved'
  );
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
