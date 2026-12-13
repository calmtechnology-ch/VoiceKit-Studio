import test from 'node:test';
import assert from 'node:assert/strict';

import { createSerialClient } from '../public/js/serialClient.js';
import {
  APP_VIEWS,
  DETECTION_CASES,
  evaluateSetupProgress,
  resolveAppView,
  resolveDefaultSetupProvider,
} from '../public/js/views/viewRouter.js';

function createMockReadablePort() {
  let controller = null;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let rx = '';
  let onWriteLine = null;

  const port = {
    async open() {
      this.readable = new ReadableStream({
        start(c) {
          controller = c;
        },
      });
      this.writable = new WritableStream({
        write(chunk) {
          rx += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
          let nl = rx.indexOf('\n');
          while (nl >= 0) {
            const line = rx.slice(0, nl).trim();
            rx = rx.slice(nl + 1);
            if (line && onWriteLine) onWriteLine(line);
            nl = rx.indexOf('\n');
          }
        },
      });
    },
    async close() {
      try {
        controller?.close();
      } catch {
        // ignore
      }
    },
    pushJson(obj) {
      controller.enqueue(encoder.encode(`\n${JSON.stringify(obj)}\n`));
    },
    errorTransport() {
      controller.error(new DOMException('Device disconnected', 'NetworkError'));
    },
    setWriteHandler(fn) {
      onWriteLine = fn;
    },
  };
  return port;
}

test('v0.5.0.1 — Exception dans onEvent ne ferme pas le port USB et laisse passer la trame suivante', async () => {
  const port = createMockReadablePort();
  port.setWriteHandler((line) => {
    const req = JSON.parse(line);
    if (req.cmd === 'hello') {
      port.pushJson({
        v: 1,
        id: req.id,
        ok: true,
        cmd: 'hello',
        data: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
      });
    }
  });

  const eventsSeen = [];
  const callbackErrors = [];
  const connectionChanges = [];

  const client = createSerialClient({
    serialApi: { requestPort: async () => port },
    onConnectionChange: (info) => connectionChanges.push(info),
    onCallbackError: (info) => callbackErrors.push(info),
    onEvent: (ev, data) => {
      if (ev === 'boom_event') {
        throw new TypeError('Erreur applicative volontaire');
      }
      eventsSeen.push({ ev, data });
    },
  });

  await client.connect();
  assert.equal(client.isConnected(), true);

  // 1. Envoyer un événement qui provoque une exception dans onEvent
  port.pushJson({ v: 1, ev: 'boom_event', data: { test: true } });
  // 2. Envoyer immédiatement une trame valide suivante
  port.pushJson({ v: 1, ev: 'status_changed', data: { state: 'LISTENING' } });

  await new Promise((r) => setTimeout(r, 40));

  assert.equal(client.isConnected(), true, 'La connexion série doit rester ouverte');
  assert.equal(callbackErrors.length, 1, 'L’erreur de callback doit être signalée');
  assert.equal(callbackErrors[0].category, 'callback');
  assert.equal(callbackErrors[0].name, 'TypeError');
  assert.match(callbackErrors[0].message, /Erreur applicative volontaire/);
  assert.equal(eventsSeen.length, 1, 'La trame suivante doit être traitée');
  assert.equal(eventsSeen[0].ev, 'status_changed');
  assert.equal(eventsSeen[0].data.state, 'LISTENING');
  assert.equal(
    connectionChanges.some((c) => c.reason === 'unplugged'),
    false,
    'Aucun faux débranchement ne doit être émis'
  );

  await client.disconnect();
});

test('v0.5.0.1 — Rupture réelle du transport USB déclenche bien unplugged', async () => {
  const port = createMockReadablePort();
  port.setWriteHandler((line) => {
    const req = JSON.parse(line);
    if (req.cmd === 'hello') {
      port.pushJson({
        v: 1,
        id: req.id,
        ok: true,
        cmd: 'hello',
        data: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
      });
    }
  });

  const connectionChanges = [];
  const client = createSerialClient({
    serialApi: { requestPort: async () => port },
    onConnectionChange: (info) => connectionChanges.push(info),
  });

  await client.connect();
  assert.equal(client.isConnected(), true);

  port.errorTransport();
  await new Promise((r) => setTimeout(r, 40));

  assert.equal(client.isConnected(), false);
  assert.equal(
    connectionChanges.some((c) => c.connectionState === 'disconnected' && c.reason === 'unplugged'),
    true
  );
});

test('v0.5.0.1 — Wi-Fi : deviceStatus récent prévaut sur un ancien setupStatus.wifiConnected', () => {
  const progressDisconnected = evaluateSetupProgress({
    capabilities: { supportsProvisioning: true },
    setupStatus: { wifiConfigured: true, wifiConnected: true, wifiSsid: 'Maison', geminiKeyAvailable: true },
    deviceStatus: { state: 'READY', wifiConnected: false },
  });
  assert.equal(progressDisconnected.wifiConnected, false);
  assert.equal(progressDisconnected.hasTemporaryNetworkIssue, true);

  const progressReconnected = evaluateSetupProgress({
    capabilities: { supportsProvisioning: true },
    setupStatus: { wifiConfigured: true, wifiConnected: false, wifiSsid: 'Maison', geminiKeyAvailable: true },
    deviceStatus: { state: 'READY', wifiConnected: true },
  });
  assert.equal(progressReconnected.wifiConnected, true);
  assert.equal(progressReconnected.hasTemporaryNetworkIssue, false);
});

test('v0.5.0.1 — Fournisseur IA : préserve OpenAI lorsque Gemini et OpenAI sont tous deux configurés', () => {
  const progress = evaluateSetupProgress({
    capabilities: { supportsProvisioning: true },
    setupStatus: {
      wifiConfigured: true,
      wifiConnected: true,
      geminiKeyAvailable: true,
      openaiKeyAvailable: true,
    },
    deviceStatus: { state: 'READY', wifiConnected: true, provider: 'openai' },
    currentProvider: 'openai',
  });
  assert.equal(progress.configuredProvider, 'openai');
  assert.equal(resolveDefaultSetupProvider({ currentProvider: 'openai', setupProgress: progress }), 'openai');
});

test('v0.5.0.1 — États transitoires LOADING et LOAD_ERROR n’affichent jamais Configuration ni réinstallation auto', () => {
  const loading = resolveAppView({
    connectionState: 'connected',
    deviceLoadState: 'loading',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
    capabilities: null,
    setupStatus: null,
    deviceStatus: null,
  });
  assert.equal(loading.view, APP_VIEWS.HOME);
  assert.equal(loading.detectionCase, DETECTION_CASES.LOADING);

  const loadErr = resolveAppView({
    connectionState: 'connected',
    deviceLoadState: 'error',
    deviceLoadError: 'Délai dépassé pour la commande get_config.',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
  });
  assert.equal(loadErr.view, APP_VIEWS.HOME);
  assert.equal(loadErr.detectionCase, DETECTION_CASES.LOAD_ERROR);
  assert.equal(loadErr.issue.suggestInstall, false);
  assert.equal(loadErr.issue.canRetry, true);
});
