import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createSerialClient } from '../public/js/serialClient.js';
import { createSerialPortCoordinator } from '../public/js/firmware/serialPortCoordinator.js';
import {
  AUTO_CONNECT_STATES,
  DISCONNECT_REASONS,
  createAutoConnectManager,
} from '../public/js/serial/autoConnectManager.js';
import {
  COMPATIBLE_USB_VENDOR_IDS,
  createKnownDevicesStore,
  isReasonableSerialCandidate,
} from '../public/js/serial/knownDevicesStore.js';
import { getFriendlyConnectionError } from '../public/js/errors/userMessages.js';
import { APP_VERSION } from '../public/js/views/viewRouter.js';

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function createFakeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    dump: () => Object.fromEntries(map.entries()),
  };
}

function createMockPort({
  usbVendorId = 0x303a,
  usbProductId = 0x1001,
  firmware = 'VoiceKit-Studio',
  version = '0.4.0',
  deviceId = 'cores3-0001',
  busy = false,
  silent = false,
  helloDelayMs = 5,
} = {}) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let controller = null;
  let isOpen = false;
  let rx = '';
  let openCount = 0;
  let closeCount = 0;
  const commands = [];

  const port = {
    getInfo() {
      const info = {};
      if (usbVendorId !== null) info.usbVendorId = usbVendorId;
      if (usbProductId !== null) info.usbProductId = usbProductId;
      return info;
    },
    async open() {
      if (busy || isOpen) {
        throw new DOMException('Failed to open serial port.', 'NetworkError');
      }
      isOpen = true;
      openCount += 1;
      rx = '';
      this.readable = new ReadableStream({
        start(c) {
          controller = c;
        },
        cancel() {
          isOpen = false;
        },
      });
      this.writable = new WritableStream({
        write(chunk) {
          rx += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
          let nl = rx.indexOf('\n');
          while (nl >= 0) {
            const line = rx.slice(0, nl).trim();
            rx = rx.slice(nl + 1);
            if (line.startsWith('{')) {
              const req = JSON.parse(line);
              commands.push(req);
              if (req.cmd === 'hello' && !silent) {
                setTimeout(() => {
                  if (!isOpen || !controller) return;
                  try {
                    controller.enqueue(
                      encoder.encode(
                        `\n${JSON.stringify({
                          v: 1,
                          id: req.id,
                          ok: true,
                          cmd: 'hello',
                          data: {
                            firmware,
                            version,
                            board: 'M5Stack-CoreS3',
                            deviceId,
                            protocolVersion: 1,
                          },
                        })}\n`
                      )
                    );
                  } catch {
                    // ignore
                  }
                }, helloDelayMs);
              }
            }
            nl = rx.indexOf('\n');
          }
        },
      });
    },
    async close() {
      if (!isOpen) return;
      isOpen = false;
      closeCount += 1;
      try {
        controller?.close();
      } catch {
        // ignore
      }
      controller = null;
    },
    setBusy(flag) {
      busy = flag;
    },
    simulateTransportLoss() {
      isOpen = false;
      if (controller) {
        try {
          controller.error(new DOMException('The device has been lost.', 'NetworkError'));
        } catch {
          // ignore
        }
        controller = null;
      }
    },
    getStats: () => ({ isOpen, openCount, closeCount, commands: commands.slice() }),
  };

  return port;
}

function createFakeSerialApi(initialPorts = []) {
  const ports = initialPorts.slice();
  const listeners = { connect: new Set(), disconnect: new Set() };
  let requestPortCalls = 0;
  let requestPortBehavior = async () => {
    const p = createMockPort();
    ports.push(p);
    return p;
  };

  return {
    async getPorts() {
      return ports.slice();
    },
    async requestPort() {
      requestPortCalls += 1;
      return requestPortBehavior();
    },
    addEventListener(type, fn) {
      listeners[type]?.add(fn);
    },
    removeEventListener(type, fn) {
      listeners[type]?.delete(fn);
    },
    // Helpers de test
    setPorts(nextPorts) {
      ports.length = 0;
      ports.push(...nextPorts);
    },
    addPort(p) {
      if (!ports.includes(p)) ports.push(p);
    },
    removePort(p) {
      const idx = ports.indexOf(p);
      if (idx >= 0) ports.splice(idx, 1);
    },
    emitConnect(p) {
      if (p && !ports.includes(p)) ports.push(p);
      for (const fn of listeners.connect) fn({ target: p, port: p });
    },
    emitDisconnect(p) {
      this.removePort(p);
      for (const fn of listeners.disconnect) fn({ target: p, port: p });
    },
    setRequestPortBehavior(fn) {
      requestPortBehavior = fn;
    },
    getRequestPortCalls: () => requestPortCalls,
    getListenerCounts: () => ({
      connect: listeners.connect.size,
      disconnect: listeners.disconnect.size,
    }),
  };
}

test('v0.5.2 — knownDevicesStore : mémorisation non sensible et zéro secret', () => {
  const storage = createFakeMemoryStorage();
  const store = createKnownDevicesStore({ storage });

  store.rememberDevice({
    deviceId: 'cores3-oscar',
    usbInfo: { usbVendorId: 0x303a, usbProductId: 0x1001 },
    assistantName: 'Oscar',
    provider: 'openai',
    firmwareVersion: '0.4.0',
    board: 'M5Stack-CoreS3',
    apiKey: 'sk-should-never-be-stored',
    wifiPassword: 'secret-password',
  });

  const saved = store.findByDeviceId('cores3-oscar');
  assert.equal(saved.assistantName, 'Oscar');
  assert.equal(saved.provider, 'openai');
  assert.equal(saved.usbVendorId, 0x303a);

  const rawJson = JSON.stringify(storage.dump());
  assert.equal(rawJson.includes('sk-should-never-be-stored'), false);
  assert.equal(rawJson.includes('secret-password'), false);
  assert.equal(COMPATIBLE_USB_VENDOR_IDS.includes(0x303a), true);

  const compatiblePort = createMockPort({ usbVendorId: 0x303a, usbProductId: 0x1001 });
  const foreignPort = createMockPort({ usbVendorId: 0x9999, usbProductId: 0x0001 });
  assert.equal(isReasonableSerialCandidate(compatiblePort, store.getAll()), true);
  assert.equal(isReasonableSerialCandidate(foreignPort, store.getAll()), false);
});

test('v0.5.2 — Démarrage sans port autorisé : jamais de requestPort() automatique', async () => {
  const serialApi = createFakeSerialApi([]);
  const serialClient = createSerialClient({ serialApi, defaultTimeoutMs: 400 });
  const manager = createAutoConnectManager({
    serialApi,
    serialClient,
    knownDevicesStore: createKnownDevicesStore({ storage: createFakeMemoryStorage() }),
    hotplugDelayMs: 10,
  });

  await manager.start();
  assert.equal(serialApi.getRequestPortCalls(), 0);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.IDLE);

  // Appel start() redondant ne duplique pas les écouteurs USB (1 connect + 1 disconnect autoConnect + 1 disconnect serialClient)
  await manager.start();
  assert.deepEqual(serialApi.getListenerCounts(), { connect: 1, disconnect: 2 });
  manager.destroy();
  assert.deepEqual(serialApi.getListenerCounts(), { connect: 0, disconnect: 1 });
});

test('v0.5.2 — Reconnexion automatique au démarrage avec 1 CoreS3 autorisé sans requestPort()', async () => {
  const port = createMockPort({ deviceId: 'cores3-oscar' });
  const serialApi = createFakeSerialApi([port]);
  const serialClient = createSerialClient({ serialApi, defaultTimeoutMs: 400 });
  const states = [];
  let configLoaded = false;

  const manager = createAutoConnectManager({
    serialApi,
    serialClient,
    knownDevicesStore: createKnownDevicesStore({ storage: createFakeMemoryStorage() }),
    onStateChange: (s) => states.push(s.state),
    onLoadConfiguration: async ({ deviceInfo }) => {
      configLoaded = true;
      assert.equal(deviceInfo.deviceId, 'cores3-oscar');
      return { ok: true, activeConfig: { assistantName: 'Oscar', provider: 'openai' } };
    },
  });

  await manager.start();

  assert.equal(serialApi.getRequestPortCalls(), 0);
  assert.equal(configLoaded, true);
  assert.equal(serialClient.isConnected(), true);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.CONNECTED);
  assert.equal(states.includes(AUTO_CONNECT_STATES.SEARCHING), true);
  assert.equal(states.includes(AUTO_CONNECT_STATES.LOADING_CONFIGURATION), true);

  // Métadonnées non sensibles mémorisées
  const known = manager.getKnownDevices();
  assert.equal(known.length, 1);
  assert.equal(known[0].assistantName, 'Oscar');
  assert.equal(known[0].provider, 'openai');

  await serialClient.disconnect();
  manager.destroy();
});

test('v0.5.2 — Branchement à chaud, débranchement, puis rebranchement automatique', async () => {
  const serialApi = createFakeSerialApi([]);
  let manager;
  const serialClient = createSerialClient({
    serialApi,
    defaultTimeoutMs: 400,
    onConnectionChange: ({ connectionState, reason, port }) => {
      if (connectionState === 'disconnected' && manager) {
        manager.handleSerialDisconnected({ reason, port });
      }
    },
  });

  manager = createAutoConnectManager({
    serialApi,
    serialClient,
    knownDevicesStore: createKnownDevicesStore({ storage: createFakeMemoryStorage() }),
    hotplugDelayMs: 15,
    onLoadConfiguration: async () => ({
      ok: true,
      activeConfig: { assistantName: 'Oscar', provider: 'gemini' },
    }),
  });

  await manager.start();
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.IDLE);

  // 1. Branchement à chaud
  const port = createMockPort({ deviceId: 'cores3-hotplug' });
  serialApi.emitConnect(port);
  await delay(300);
  assert.equal(serialClient.isConnected(), true);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.CONNECTED);
  assert.equal(serialApi.getRequestPortCalls(), 0);

  // 2. Débranchement physique
  port.simulateTransportLoss();
  serialApi.emitDisconnect(port);
  await delay(50);
  assert.equal(serialClient.isConnected(), false);
  assert.equal(manager.getState().lastDisconnectReason, DISCONNECT_REASONS.UNPLUGGED);

  // 3. Rebranchement physique
  const portReplugged = createMockPort({ deviceId: 'cores3-hotplug' });
  serialApi.emitConnect(portReplugged);
  await delay(300);
  assert.equal(serialClient.isConnected(), true);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.CONNECTED);

  await serialClient.disconnect();
  manager.destroy();
});

test('v0.5.2 — Déconnexion volontaire : aucune reconnexion immédiate, réactivation par clic ou débranchement', async () => {
  const port = createMockPort({ deviceId: 'cores3-manual' });
  const serialApi = createFakeSerialApi([port]);
  let manager;
  const serialClient = createSerialClient({
    serialApi,
    defaultTimeoutMs: 400,
    onConnectionChange: ({ connectionState, reason, port: p }) => {
      if (connectionState === 'disconnected' && manager) {
        manager.handleSerialDisconnected({ reason, port: p });
      }
    },
  });

  manager = createAutoConnectManager({
    serialApi,
    serialClient,
    knownDevicesStore: createKnownDevicesStore({ storage: createFakeMemoryStorage() }),
    hotplugDelayMs: 15,
    onLoadConfiguration: async () => ({ ok: true }),
  });

  await manager.start();
  assert.equal(serialClient.isConnected(), true);

  // Déconnexion volontaire
  await manager.disconnectManual();
  assert.equal(serialClient.isConnected(), false);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.MANUALLY_DISCONNECTED);
  assert.equal(manager.getState().manualDisconnectActive, true);

  // Un scan ou événement connect du même port ne doit PAS reconnecter
  const scanRes = await manager.scanAndAutoConnect({ trigger: 'hotplug' });
  assert.equal(scanRes.reason, 'manually_disconnected');
  serialApi.emitConnect(port);
  await delay(80);
  assert.equal(serialClient.isConnected(), false);

  // Un vrai débranchement suivi d'un rebranchement réactive la reconnexion automatique
  serialApi.emitDisconnect(port);
  await delay(20);
  assert.equal(manager.getState().manualDisconnectActive, false);

  serialApi.emitConnect(port);
  await delay(300);
  assert.equal(serialClient.isConnected(), true);

  await serialClient.disconnect();
  manager.destroy();
});

test('v0.5.2 — Plusieurs appareils : CAS B (1 compatible + 1 incompatible), CAS C (2 CoreS3 ambigus), CAS D (2e branché en session)', async () => {
  const storage = createFakeMemoryStorage();
  const store = createKnownDevicesStore({ storage });
  store.rememberDevice({
    deviceId: 'cores3-oscar',
    usbInfo: { usbVendorId: 0x303a, usbProductId: 0x1001 },
    assistantName: 'Oscar',
    provider: 'openai',
  });
  store.rememberDevice({
    deviceId: 'cores3-luna',
    usbInfo: { usbVendorId: 0x303a, usbProductId: 0x1001 },
    assistantName: 'Luna',
    provider: 'gemini',
  });

  // CAS B : 1 CoreS3 VoiceKit + 1 ESP32 exécutant un autre firmware -> connexion auto au CoreS3 uniquement
  const oscarPort = createMockPort({ deviceId: 'cores3-oscar' });
  const otherEsp = createMockPort({ deviceId: 'other-esp', firmware: 'OtherApp' });
  const serialApiB = createFakeSerialApi([otherEsp, oscarPort]);
  const serialClientB = createSerialClient({ serialApi: serialApiB, defaultTimeoutMs: 400 });
  const managerB = createAutoConnectManager({
    serialApi: serialApiB,
    serialClient: serialClientB,
    knownDevicesStore: store,
    probeTimeoutMs: 300,
    probeSettleMs: 10,
    onLoadConfiguration: async () => ({ ok: true }),
  });

  await managerB.start();
  assert.equal(serialClientB.isConnected(), true);
  assert.equal(serialClientB.getState().deviceInfo.deviceId, 'cores3-oscar');
  // Aucune commande de configuration envoyée au périphérique incompatible (seulement hello)
  assert.deepEqual(
    otherEsp.getStats().commands.map((c) => c.cmd),
    ['hello']
  );

  // CAS D : un deuxième CoreS3 est branché pendant que Oscar est connecté -> conserver Oscar
  const lunaPort = createMockPort({ deviceId: 'cores3-luna' });
  serialApiB.emitConnect(lunaPort);
  await delay(100);
  assert.equal(serialClientB.getState().deviceInfo.deviceId, 'cores3-oscar');

  await serialClientB.disconnect();
  managerB.destroy();

  // CAS C : 2 CoreS3 VoiceKit simultanément autorisés -> ne jamais choisir silencieusement
  const oscarPort2 = createMockPort({ deviceId: 'cores3-oscar' });
  const lunaPort2 = createMockPort({ deviceId: 'cores3-luna' });
  const serialApiC = createFakeSerialApi([oscarPort2, lunaPort2]);
  const serialClientC = createSerialClient({ serialApi: serialApiC, defaultTimeoutMs: 400 });
  let presentedCandidates = null;

  const managerC = createAutoConnectManager({
    serialApi: serialApiC,
    serialClient: serialClientC,
    knownDevicesStore: store,
    probeTimeoutMs: 300,
    probeSettleMs: 10,
    onMultipleDevices: (cands) => {
      presentedCandidates = cands;
    },
    onLoadConfiguration: async () => ({ ok: true }),
  });

  await managerC.start();
  assert.equal(serialClientC.isConnected(), false);
  assert.equal(Array.isArray(presentedCandidates), true);
  assert.equal(presentedCandidates.length, 2);
  assert.equal(presentedCandidates[0].label, 'Oscar');
  assert.equal(presentedCandidates[0].providerLabel, 'Assistant OpenAI');
  assert.equal(presentedCandidates[1].label, 'Luna');
  assert.equal(presentedCandidates[1].providerLabel, 'Assistant Gemini');

  // Choix explicite de Luna
  await managerC.selectCandidatePort(presentedCandidates[1].port);
  assert.equal(serialClientC.isConnected(), true);
  assert.equal(serialClientC.getState().deviceInfo.deviceId, 'cores3-luna');

  await serialClientC.disconnect();
  managerC.destroy();
});

test('v0.5.2 — Port occupé et coordination stricte avec le flashage (SerialPortCoordinator)', async () => {
  const busyPort = createMockPort({ busy: true });
  const serialApi = createFakeSerialApi([busyPort]);
  const serialClient = createSerialClient({ serialApi, defaultTimeoutMs: 300 });
  const coordinator = createSerialPortCoordinator();

  const manager = createAutoConnectManager({
    serialApi,
    serialClient,
    portCoordinator: coordinator,
    knownDevicesStore: createKnownDevicesStore({ storage: createFakeMemoryStorage() }),
    hotplugDelayMs: 10,
    onLoadConfiguration: async () => ({ ok: true }),
  });

  await manager.start();
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.PORT_BUSY);
  const friendly = getFriendlyConnectionError('PORT_BUSY');
  assert.match(friendly.title, /autre application/i);
  assert.equal(friendly.secondaryType, 'choose_another_device');
  assert.equal(friendly.actionType, 'retry_connect');

  // Suspension totale pendant le flashage
  busyPort.setBusy(false);
  await coordinator.acquireForFlasher({ serialClient });
  manager.handleFlasherStateChange(true);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.FLASHING);

  serialApi.emitConnect(busyPort);
  await delay(80);
  assert.equal(serialClient.isConnected(), false);
  assert.equal(manager.getState().state, AUTO_CONNECT_STATES.FLASHING);

  // Libération après flashage + reconnexion unique
  coordinator.releaseFromFlasher();
  manager.handleFlasherStateChange(false);
  const info = await manager.reconnectAfterFlash(busyPort);
  assert.equal(info.firmware, 'VoiceKit-Studio');
  assert.equal(serialClient.isConnected(), true);

  await serialClient.disconnect();
  manager.destroy();
});

test('v0.5.2 — Stabilité : 50 cycles connexion / déconnexion sans fuite d’écouteurs ni double connexion', async () => {
  const serialApi = createFakeSerialApi([]);
  let manager;
  const serialClient = createSerialClient({
    serialApi,
    defaultTimeoutMs: 400,
    onConnectionChange: ({ connectionState, reason, port }) => {
      if (connectionState === 'disconnected' && manager) {
        manager.handleSerialDisconnected({ reason, port });
      }
    },
  });

  manager = createAutoConnectManager({
    serialApi,
    serialClient,
    knownDevicesStore: createKnownDevicesStore({ storage: createFakeMemoryStorage() }),
    hotplugDelayMs: 0,
    onLoadConfiguration: async () => ({ ok: true }),
  });

  await manager.start();

  for (let i = 0; i < 50; i += 1) {
    const port = createMockPort({ deviceId: `cores3-cycle-${i % 3}`, helloDelayMs: 1 });
    serialApi.setPorts([port]);
    const res = await manager.scanAndAutoConnect({ trigger: 'hotplug', preferredPort: port });
    assert.equal(res.ok, true, `Cycle ${i} doit se connecter`);
    assert.equal(serialClient.isConnected(), true);
    assert.equal(port.getStats().openCount, 1, `Cycle ${i} : aucune double ouverture`);

    port.simulateTransportLoss();
    serialApi.emitDisconnect(port);
    await serialClient.disconnect();
    assert.equal(serialClient.isConnected(), false);
  }

  // Exactement 1 écouteur connect et 2 écouteurs disconnect (1 serialClient + 1 autoConnectManager)
  const counts = serialApi.getListenerCounts();
  assert.equal(counts.connect, 1);
  assert.equal(counts.disconnect, 2);

  manager.destroy();
  assert.equal(serialApi.getListenerCounts().connect, 0);
  assert.equal(serialApi.getListenerCounts().disconnect, 1);
});

test('v0.5.2 — Cohérence de version et sélecteur multi-CoreS3', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  const displayVersion = pkg.version.replace(/[+-]/g, '.');
  assert.equal(APP_VERSION, displayVersion);
  assert.match(html, new RegExp(`VoiceKit Studio v${APP_VERSION.replace(/\./g, '\\.')}`));
  assert.match(html, /id="device-picker-dialog"/);
});
