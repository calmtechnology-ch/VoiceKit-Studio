/**
 * Client Web Serial NDJSON (protocole v1) pour VoiceKit-Studio.
 * Réutilise et étend les bonnes pratiques de VoiceGUI-Lab v0.2.0 :
 * - Trames NDJSON fragmentées et multiples
 * - Séparation stricte des logs firmware texte et des trames protocole
 * - Gestion des délais, reconnexion, mauvais firmware et débranchement USB
 * - Événements asynchrones (ev)
 * - Priorité immédiate de STOP
 */

export const PROTOCOL_VERSION = 1;
const MAX_LINE_BUFFER = 16384;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createSerialClient({
  serialApi = typeof navigator !== 'undefined' ? navigator.serial : null,
  baudRate = 115200,
  defaultTimeoutMs = 4000,
  saveTimeoutMs = 6000,
  onConnectionChange = null,
  onEvent = null,
  onFirmwareLog = null,
} = {}) {
  let port = null;
  let reader = null;
  let writer = null;
  let readLoopPromise = null;

  let connectionState = 'disconnected'; // 'disconnected' | 'connecting' | 'connected'
  let statusMessage = 'Non connecté';
  let deviceInfo = null;

  let nextRequestId = 1;
  let lineBuffer = '';
  const pendingRequests = new Map();
  let sendChain = Promise.resolve();
  let closing = false;

  function isSupported() {
    return Boolean(serialApi && typeof serialApi.requestPort === 'function');
  }

  function emitConnection(extra = {}) {
    if (typeof onConnectionChange === 'function') {
      onConnectionChange({
        supported: isSupported(),
        connectionState,
        statusMessage,
        deviceInfo,
        ...extra,
      });
    }
  }

  function setConnection(nextState, message, extra = {}) {
    connectionState = nextState;
    statusMessage = message;
    emitConnection(extra);
  }

  function rejectAllPending(errorMessage) {
    for (const [id, entry] of pendingRequests.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(errorMessage));
      pendingRequests.delete(id);
    }
  }

  function handleIncomingLine(rawLine) {
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    if (!trimmed.startsWith('{')) {
      if (typeof onFirmwareLog === 'function') {
        onFirmwareLog(trimmed);
      }
      return;
    }

    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      if (typeof onFirmwareLog === 'function') {
        onFirmwareLog(trimmed);
      }
      return;
    }

    if (!msg || typeof msg !== 'object' || msg.v !== PROTOCOL_VERSION) {
      if (typeof onFirmwareLog === 'function') {
        onFirmwareLog(trimmed);
      }
      return;
    }

    // Événement asynchrone poussé par le CoreS3
    if (typeof msg.ev === 'string') {
      if (typeof onEvent === 'function') {
        onEvent(msg.ev, msg.data || {}, msg.ts || Date.now());
      }
      return;
    }

    // Réponse explicite à une commande
    if (msg.id !== undefined && pendingRequests.has(msg.id)) {
      const entry = pendingRequests.get(msg.id);
      clearTimeout(entry.timer);
      pendingRequests.delete(msg.id);
      entry.resolve(msg);
    }
  }

  function feedTextChunk(chunkText) {
    lineBuffer += chunkText;
    if (lineBuffer.length > MAX_LINE_BUFFER) {
      lineBuffer = lineBuffer.slice(-MAX_LINE_BUFFER);
    }

    let nl = lineBuffer.indexOf('\n');
    while (nl >= 0) {
      const line = lineBuffer.slice(0, nl);
      lineBuffer = lineBuffer.slice(nl + 1);
      handleIncomingLine(line);
      nl = lineBuffer.indexOf('\n');
    }
  }

  async function cleanupTransport({ reason = 'manual', message = 'CoreS3 déconnecté.' } = {}) {
    if (closing) return;
    closing = true;
    rejectAllPending(reason === 'unplugged' ? 'CoreS3 débranché.' : 'Connexion USB fermée.');

    const curReader = reader;
    const curWriter = writer;
    const curPort = port;
    reader = null;
    writer = null;
    port = null;
    lineBuffer = '';

    try {
      if (curReader) {
        try { await curReader.cancel(); } catch { /* ignore */ }
        try { curReader.releaseLock(); } catch { /* ignore */ }
      }
      if (curWriter) {
        try { curWriter.releaseLock(); } catch { /* ignore */ }
      }
      if (curPort) {
        try { await curPort.close(); } catch { /* ignore */ }
      }
    } finally {
      deviceInfo = null;
      closing = false;
      setConnection('disconnected', message, { reason });
    }
  }

  async function startReadLoop(activePort) {
    const decoder = new TextDecoder();
    try {
      reader = activePort.readable.getReader();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          const text = typeof value === 'string' ? value : decoder.decode(value, { stream: true });
          feedTextChunk(text);
        }
      }
    } catch {
      if (!closing && port === activePort) {
        await cleanupTransport({
          reason: 'unplugged',
          message: 'CoreS3 débranché. Le firmware continue en autonome sur batterie.',
        });
      }
    }
  }

  function handleDisconnectEvent(event) {
    const disconnectedPort = event?.target || event?.port;
    if (port && (!disconnectedPort || disconnectedPort === port)) {
      cleanupTransport({
        reason: 'unplugged',
        message: 'CoreS3 débranché.',
      });
    }
  }

  if (serialApi && typeof serialApi.addEventListener === 'function') {
    serialApi.addEventListener('disconnect', handleDisconnectEvent);
  }

  function writeFrameRaw(cmd, data, timeoutMs) {
    return new Promise(async (resolve, reject) => {
      if (!port || !writer) {
        reject(new Error('CoreS3 non connecté.'));
        return;
      }

      const id = nextRequestId++;
      const frame = { v: PROTOCOL_VERSION, id, cmd };
      if (data !== undefined && data !== null) {
        frame.data = data;
      }

      const timer = setTimeout(() => {
        if (pendingRequests.has(id)) {
          pendingRequests.delete(id);
          reject(new Error(`Délai dépassé pour la commande « ${cmd} ».`));
        }
      }, timeoutMs);

      pendingRequests.set(id, { resolve, reject, timer, cmd });

      try {
        const bytes = new TextEncoder().encode(`${JSON.stringify(frame)}\n`);
        await writer.write(bytes);
      } catch (err) {
        clearTimeout(timer);
        pendingRequests.delete(id);
        reject(new Error(`Échec d'envoi USB : ${err?.message || 'port indisponible'}`));
      }
    });
  }

  function sendCommand(cmd, data = undefined, { timeoutMs = defaultTimeoutMs, priority = false } = {}) {
    if (!port || !writer) {
      return Promise.reject(new Error('CoreS3 non connecté.'));
    }
    if (priority) {
      // STOP passe immédiatement sans attendre la file normale
      return writeFrameRaw(cmd, data, timeoutMs);
    }
    const chained = sendChain.then(
      () => writeFrameRaw(cmd, data, timeoutMs),
      () => writeFrameRaw(cmd, data, timeoutMs)
    );
    sendChain = chained.catch(() => {});
    return chained;
  }

  async function identifyWithRetry() {
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const resp = await sendCommand('hello', undefined, { timeoutMs: defaultTimeoutMs });
        if (resp && resp.ok && resp.data && resp.data.firmware === 'VoiceKit-Studio') {
          return resp.data;
        }
        lastErr = new Error(
          resp?.data?.firmware
            ? `Firmware détecté incompatible : ${resp.data.firmware}. Flashez VoiceKit-Studio.`
            : 'Firmware VoiceKit-Studio non détecté sur ce port USB.'
        );
      } catch (err) {
        lastErr = err;
        if (attempt === 0) await delay(300);
      }
    }
    throw lastErr || new Error('Aucune réponse du CoreS3.');
  }

  async function connect() {
    if (!isSupported()) {
      const msg = 'Web Serial API indisponible. Utilisez Google Chrome ou Microsoft Edge sur PC.';
      setConnection('disconnected', msg);
      throw new Error(msg);
    }

    if (port) {
      await cleanupTransport({ reason: 'reconnect', message: 'Reconnexion…' });
    }

    setConnection('connecting', 'Sélection du port USB…');
    let selectedPort;
    try {
      selectedPort = await serialApi.requestPort();
    } catch (err) {
      const msg = err?.name === 'NotFoundError' ? 'Sélection du port annulée.' : `Erreur port USB : ${err?.message || err}`;
      setConnection('disconnected', msg);
      throw new Error(msg);
    }

    try {
      setConnection('connecting', 'Ouverture du port série…');
      await selectedPort.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none' });

      port = selectedPort;
      writer = port.writable.getWriter();
      lineBuffer = '';
      readLoopPromise = startReadLoop(port);

      await delay(140);
      setConnection('connecting', 'Identification du firmware VoiceKit-Studio…');
      deviceInfo = await identifyWithRetry();

      setConnection('connected', `CoreS3 connecté (v${deviceInfo.version})`);
      return deviceInfo;
    } catch (err) {
      const msg =
        err?.name === 'NetworkError' || /open/i.test(String(err?.message))
          ? 'Port série occupé (fermez le moniteur PlatformIO ou toute autre console série).'
          : err?.message || 'Échec de connexion USB.';
      await cleanupTransport({ reason: 'error', message: msg });
      throw new Error(msg);
    }
  }

  async function disconnect() {
    await cleanupTransport({ reason: 'manual', message: 'CoreS3 déconnecté.' });
  }

  return {
    isSupported,
    connect,
    disconnect,
    sendCommand,
    getState: () => ({
      supported: isSupported(),
      connectionState,
      statusMessage,
      deviceInfo,
    }),
    // Helpers de haut niveau
    getCapabilities: () => sendCommand('get_capabilities'),
    getStatus: () => sendCommand('get_status'),
    getConfig: () => sendCommand('get_config'),
    applyConfig: (patch) => sendCommand('apply_config', patch),
    saveConfig: (cfg) => sendCommand('save_config', cfg, { timeoutMs: saveTimeoutMs }),
    restoreConfig: () => sendCommand('restore_config'),
    getVoices: (provider) => sendCommand('get_voices', provider ? { provider } : undefined),
    testVoice: (text) => sendCommand('test_voice', { text }),
    testTone: () => sendCommand('test_tone'),
    startCapture: () => sendCommand('start_capture'),
    finishCapture: () => sendCommand('finish_capture'),
    stop: () => sendCommand('stop', undefined, { priority: true, timeoutMs: 2000 }),
    getDiagnostics: () => sendCommand('get_diagnostics'),
    resetDefaults: (persist = false) => sendCommand('reset_defaults', { persist }),
    // Exposé pour tests unitaires
    _feedTextChunk: feedTextChunk,
    _waitReadLoop: () => readLoopPromise,
  };
}
