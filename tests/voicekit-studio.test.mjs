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
  hasSecretFields,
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
