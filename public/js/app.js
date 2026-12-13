/**
 * Contrôleur principal unifié de VoiceKit Studio v0.4.0 — Easy Installation & Configuration.
 * - Interface unique à phrases interactives
 * - Synchronisation intelligente centrée CoreS3 + comparaison visuelle uniquement en cas de vrai conflit
 * - Assistant de première configuration (5 étapes) + configuration Wi-Fi / clés API via Web Serial
 * - Fenêtre Firmware simplifiée avec détection automatique du paquet générique
 * - Application automatique en RAM via configSyncController (jamais d'écriture NVS implicite)
 */

import {
  DEFAULT_VOICE_CATALOG,
  RECOMMENDED_MIC_CONFIG,
  cloneConfig,
  computeConfigActionStates,
  createDefaultConfig,
  getContextualButtonSpec,
  normalizeProvider,
  stripSecretsAndUnknownFields,
  validateConfig,
} from './configuration.js';
import { createConfigSyncController } from './configSyncController.js';
import { createDiagnosticsManager } from './diagnostics.js';
import { compareVersions } from './firmware/firmwareCatalog.js';
import { createFirmwareReleaseManager } from './firmware/firmwareReleaseManager.js';
import { createSerialPortCoordinator } from './firmware/serialPortCoordinator.js';
import { createProfilesManager } from './profiles.js';
import { createSerialClient } from './serialClient.js';
import {
  mapProviderErrorToFrench,
  mapWifiErrorToFrench,
  shouldAutoOpenSetupWizard,
} from './setup/setupState.js';
import { createSetupWizard } from './setup/setupWizard.js';
import {
  applyNormalSilenceFiltering,
  buildDraftFromProfile,
} from './simple/profileHelper.js';
import { createSimpleView } from './simple/simpleView.js';
import { getChangedFieldKeys } from './sync/configComparison.js';
import { createConfigConflictDialog } from './sync/configConflictDialog.js';
import {
  evaluateConnectionSyncDecision,
  mergeLocalChangesOntoRemote,
  pruneRevertedModifiedFields,
} from './sync/configMerge.js';
import { createVoicePreviewController } from './voicePreview.js';

const DEFAULT_TEST_PHRASE =
  "Bonjour, je suis ton assistant vocal. Comment puis-je t'aider aujourd'hui ?";

const initialDefaultConfig = createDefaultConfig();

const state = {
  simpleTab: 'conversation',
  simpleNotice: '',
  simpleNoticeTone: 'info',
  initialConfig: cloneConfig(initialDefaultConfig),
  lastSyncedConfig: null,
  lastDeviceId: null,
  userModifiedFields: new Set(),
  conflictSuspended: false,
  connectionState: 'disconnected',
  flashingActive: false,
  firmwareUpdateAvailable: false,
  deviceInfo: null,
  capabilities: null,
  setupStatus: null,
  deviceStatus: null,
  wifiScanResults: [],
  wifiScanning: false,
  wifiTesting: false,
  providerTesting: null,
  providerTestStatus: {},
  draftConfig: cloneConfig(initialDefaultConfig),
  appliedConfig: null,
  savedConfig: null,
  syncUncertain: false,
  syncState: {
    phase: 'idle',
    stage: 'idle',
    error: '',
    canRetry: false,
    inFlight: false,
    deferredPending: false,
  },
  promptRequiresReboot: false,
  configBusy: false,
  voicePreviewPhase: 'idle',
  voiceCatalog: cloneConfig(DEFAULT_VOICE_CATALOG),
  logFilter: 'all',
  testPhrase: DEFAULT_TEST_PHRASE,
  diagnosticsManager: createDiagnosticsManager(),
  profilesManager: createProfilesManager(),
};

let noticeTimer = null;
let simpleView = null;
let firmwareDialogController = null;
let conflictDialog = null;
let setupWizard = null;
const releaseChecker = createFirmwareReleaseManager();

// Promesses en attente des résultats asynchrones USB (scan Wi-Fi, test Wi-Fi, test IA)
let pendingWifiScanResolve = null;
let pendingWifiTestResolve = null;
let pendingProviderTestResolve = null;

function recordUserModification(prevConfig, nextConfig) {
  const changed = getChangedFieldKeys(prevConfig, nextConfig);
  if (changed.size === 0) return;
  for (const key of changed) {
    state.userModifiedFields.add(key);
  }
  const ref = state.lastSyncedConfig || state.initialConfig;
  state.userModifiedFields = pruneRevertedModifiedFields(state.userModifiedFields, nextConfig, ref);
  if (state.connectionState === 'connected' && state.conflictSuspended) {
    state.conflictSuspended = false;
  }
}

function showNotice(type, message, durationMs = 4500) {
  state.simpleNotice = message || '';
  state.simpleNoticeTone = type || 'info';
  if (noticeTimer) {
    clearTimeout(noticeTimer);
    noticeTimer = null;
  }
  renderChromeAll();

  // Les messages temporaires disparaissent automatiquement ; les erreurs importantes (durationMs === 0) restent visibles
  if (message && durationMs > 0) {
    noticeTimer = setTimeout(() => {
      if (state.simpleNotice === message) {
        state.simpleNotice = '';
        renderChromeAll();
      }
    }, durationMs);
  }
}

function renderAll() {
  if (simpleView) {
    simpleView.render(state);
  }
}

function renderChromeAll() {
  if (simpleView) {
    simpleView.renderChromeOnly(state);
  }
}

const portCoordinator = createSerialPortCoordinator({
  onOwnerChange: (owner) => {
    state.flashingActive = owner === 'flashing';
    renderAll();
  },
});

const serial = createSerialClient({
  onConnectionChange: ({ connectionState, statusMessage, deviceInfo }) => {
    state.connectionState = connectionState;
    state.deviceInfo = deviceInfo;
    if (connectionState === 'connected') {
      if (portCoordinator.canUseStudio()) {
        portCoordinator.markStudioConnected();
      }
    } else if (connectionState === 'disconnected') {
      portCoordinator.markStudioDisconnected();
      state.deviceStatus = null;
      state.setupStatus = null;
      state.appliedConfig = null;
      state.savedConfig = null;
      state.syncUncertain = false;
      state.conflictSuspended = false;
      state.promptRequiresReboot = false;
      state.configBusy = false;
      state.wifiScanning = false;
      state.wifiTesting = false;
      state.providerTesting = null;
      if (pendingWifiScanResolve) {
        pendingWifiScanResolve({ ok: false, message: 'CoreS3 déconnecté.' });
        pendingWifiScanResolve = null;
      }
      if (pendingWifiTestResolve) {
        pendingWifiTestResolve({ ok: false, message: 'CoreS3 déconnecté.' });
        pendingWifiTestResolve = null;
      }
      if (pendingProviderTestResolve) {
        pendingProviderTestResolve({ ok: false, message: 'CoreS3 déconnecté.' });
        pendingProviderTestResolve = null;
      }
      configSync.resetOnDisconnect();
      voicePreview.cancel('CoreS3 déconnecté.');
    }
    state.diagnosticsManager.addLog(
      connectionState === 'connected' ? 'info' : 'warn',
      'USB',
      statusMessage
    );
    renderAll();
  },
  onCommandMetric: (metric) => {
    state.diagnosticsManager.recordCommandMetric(metric);
    if (state.simpleTab === 'advanced') {
      renderAll();
    }
  },
  onLateResponse: (info) => {
    state.diagnosticsManager.addLog(
      'info',
      'Sync',
      `Réponse tardive reçue pour ${info.cmd} (${info.durationMs} ms).`
    );
    configSync.notifyLateResponse(info);
  },
  onEvent: (ev, data) => {
    switch (ev) {
      case 'status_changed': {
        const normalizedProv = normalizeProvider(data.provider);
        state.deviceStatus = {
          ...(state.deviceStatus || {}),
          ...data,
          ...(normalizedProv ? { provider: normalizedProv } : {}),
        };
        renderChromeAll();
        if (state.simpleTab === 'audio' || state.simpleTab === 'connection' || state.simpleTab === 'listening') {
          renderAll();
        }
        break;
      }
      case 'wifi_changed':
        state.deviceStatus = {
          ...(state.deviceStatus || {}),
          wifiConnected: Boolean(data.connected),
          rssiDbm: data.rssiDbm || 0,
        };
        state.diagnosticsManager.addLog(
          data.connected ? 'info' : 'warn',
          'Wi-Fi',
          data.connected ? `Wi-Fi connecté (${data.rssiDbm} dBm)` : 'Wi-Fi déconnecté'
        );
        renderAll();
        break;
      case 'session_changed': {
        const normalizedProv = normalizeProvider(data.provider);
        state.deviceStatus = {
          ...(state.deviceStatus || {}),
          provider: normalizedProv || state.deviceStatus?.provider,
          model: data.model || state.deviceStatus?.model,
          sessionState: data.sessionState || state.deviceStatus?.sessionState,
        };
        state.diagnosticsManager.addLog(
          'info',
          'Session',
          `${normalizedProv || data.provider || ''} : ${data.sessionState || ''}`
        );
        renderAll();
        break;
      }
      case 'config_applied': {
        const normalizedProv = normalizeProvider(data.provider);
        if (state.appliedConfig) {
          if (normalizedProv) state.appliedConfig.provider = normalizedProv;
          if (data.voice) state.appliedConfig.voice = data.voice;
          if (data.language) state.appliedConfig.language = data.language;
        }
        state.syncUncertain = false;
        state.diagnosticsManager.addLog(
          'info',
          'Config',
          `Profil appliqué (${normalizedProv || data.provider} / ${data.voice}).`
        );
        if (state.voicePreviewPhase === 'idle') {
          showNotice('success', `Configuration active sur le CoreS3 (${data.voice}).`, 3500);
        }
        renderAll();
        break;
      }
      case 'config_saved':
        state.diagnosticsManager.addLog('info', 'Config', `Profil « ${data.profileName} » enregistré (${data.bytes} o).`);
        renderAll();
        break;
      case 'audio_started':
        state.diagnosticsManager.addLog('info', 'Audio', 'Lecture audio démarrée sur le CoreS3.');
        renderChromeAll();
        break;
      case 'audio_finished':
        state.diagnosticsManager.addLog('info', 'Audio', 'Lecture audio terminée.');
        renderChromeAll();
        break;
      case 'capture_started':
        state.diagnosticsManager.addLog('info', 'Micro', 'Capture microphone démarrée (Push-to-Talk).');
        renderChromeAll();
        break;
      case 'capture_finished':
        state.diagnosticsManager.addLog(
          data.accepted ? 'info' : 'warn',
          'Micro',
          data.accepted ? 'Capture validée et transmise à l’IA.' : `Silence rejeté localement (${data.reason}).`
        );
        renderChromeAll();
        break;
      case 'diagnostics':
        state.diagnosticsManager.setMetrics(data);
        if (state.simpleTab === 'advanced') renderAll();
        break;
      case 'error':
        state.diagnosticsManager.addLog('error', data.code || 'CoreS3', data.message || 'Erreur inconnue.');
        showNotice('error', data.message || 'Erreur signalée par le CoreS3.', 0);
        renderAll();
        break;
      case 'setup_changed':
        state.setupStatus = { ...(state.setupStatus || {}), ...data };
        if (setupWizard) setupWizard.refreshRender();
        if (state.simpleTab === 'connection') renderAll();
        break;
      case 'wifi_scan_result':
        state.wifiScanning = false;
        if (data.ok && Array.isArray(data.networks)) {
          state.wifiScanResults = data.networks;
        }
        if (pendingWifiScanResolve) {
          const r = pendingWifiScanResolve;
          pendingWifiScanResolve = null;
          r(data);
        }
        renderAll();
        break;
      case 'wifi_test_result':
        state.wifiTesting = false;
        if (pendingWifiTestResolve) {
          const r = pendingWifiTestResolve;
          pendingWifiTestResolve = null;
          r(data);
        }
        renderAll();
        break;
      case 'provider_test_result':
        state.providerTesting = null;
        if (data.provider) {
          state.providerTestStatus[data.provider] = data.ok
            ? '✓ Service disponible'
            : mapProviderErrorToFrench(data.code, data.message);
        }
        if (pendingProviderTestResolve) {
          const r = pendingProviderTestResolve;
          pendingProviderTestResolve = null;
          r(data);
        }
        renderAll();
        break;
    }
    if (setupWizard && ev === 'status_changed') {
      setupWizard.refreshRender();
    }
    configSync.notifyDeviceEvent(ev, data);
    voicePreview.notifyEvent(ev, data);
  },
  onFirmwareLog: (line) => {
    if (line.includes('ERREUR') || line.includes('ERROR') || line.includes('ECHEC')) {
      state.diagnosticsManager.addLog('error', 'FW', line);
    } else if (line.includes('WARN') || line.includes('Refuse')) {
      state.diagnosticsManager.addLog('warn', 'FW', line);
    } else if (
      line.startsWith('[CONFIG]') ||
      line.startsWith('[VOICE]') ||
      line.startsWith('[KEYS]') ||
      line.startsWith('[SESSION]') ||
      line.startsWith('[TTS]')
    ) {
      state.diagnosticsManager.addLog('info', 'FW', line);
    }
  },
});

const configSync = createConfigSyncController({
  serial,
  getState: () => state,
  onSyncStateChange: (nextSyncState) => {
    state.syncState = nextSyncState;
    state.syncUncertain = nextSyncState.phase === 'error';
    renderChromeAll();
  },
  onAppliedConfig: (activeCfg) => {
    state.appliedConfig = activeCfg;
    state.lastSyncedConfig = cloneConfig(activeCfg);
    state.userModifiedFields.clear();
    state.syncUncertain = false;
    renderAll();
  },
  onDeviceStatus: (ds) => {
    const normalizedProv = normalizeProvider(ds?.provider);
    state.deviceStatus = {
      ...(state.deviceStatus || {}),
      ...ds,
      ...(normalizedProv ? { provider: normalizedProv } : {}),
    };
  },
  onPromptRequiresReboot: (flag) => {
    state.promptRequiresReboot = Boolean(flag);
  },
  onNotice: (type, msg, durationMs) => showNotice(type, msg, durationMs),
  onLog: (level, source, msg) => state.diagnosticsManager.addLog(level, source, msg),
});

const voicePreview = createVoicePreviewController({
  serial,
  getState: () => state,
  onAppliedConfig: (activeCfg) => {
    state.appliedConfig = activeCfg;
    state.syncUncertain = false;
    renderChromeAll();
  },
  onPhaseChange: (nextPhase) => {
    const prevPhase = state.voicePreviewPhase;
    state.voicePreviewPhase = nextPhase;
    if (prevPhase === 'speaking' && nextPhase === 'idle') {
      showNotice('info', 'Lecture vocale terminée sur le CoreS3.', 3500);
    }
    renderChromeAll();
    if (state.simpleTab === 'conversation' || state.simpleTab === 'audio') {
      renderAll();
    }
  },
  onAlert: (type, message, durationMs) => showNotice(type, message, type === 'error' ? 0 : durationMs),
});

async function checkFirmwareUpdateInBackground() {
  try {
    const res = await releaseChecker.checkAvailableFirmware();
    const installedVer = state.deviceInfo?.version;
    const availVer = res?.entry?.manifest?.firmwareVersion;
    if (installedVer && availVer) {
      state.firmwareUpdateAvailable = compareVersions(installedVer, availVer) === -1;
      if (state.firmwareUpdateAvailable) {
        showNotice('info', `Une mise à jour compatible (v${availVer}) est disponible dans Firmware.`, 6000);
      }
      renderChromeAll();
    }
  } catch {
    // Discret : aucune erreur bloquante si la vérification échoue
  }
}

async function syncFromDevice({ autoOpenWizard = true } = {}) {
  const [capsResp, statusResp, cfgResp, voicesResp, diagResp] = await Promise.all([
    serial.getCapabilities(),
    serial.getStatus(),
    serial.getConfig(),
    serial.getVoices(),
    serial.getDiagnostics(),
  ]);

  if (capsResp?.ok) state.capabilities = capsResp.data;
  if (statusResp?.ok) {
    const normalizedProv = normalizeProvider(statusResp.data?.provider);
    state.deviceStatus = {
      ...statusResp.data,
      ...(normalizedProv ? { provider: normalizedProv } : {}),
    };
  }
  if (voicesResp?.ok && voicesResp.data?.voices) {
    state.voiceCatalog = voicesResp.data.voices;
  }
  if (diagResp?.ok) state.diagnosticsManager.setMetrics(diagResp.data);

  if (state.capabilities?.supportsProvisioning) {
    try {
      const setupResp = await serial.getSetupStatus();
      if (setupResp?.ok) {
        state.setupStatus = setupResp.data;
      }
    } catch {
      // ignore
    }
  } else {
    state.setupStatus = null;
  }

  checkFirmwareUpdateInBackground();

  if (cfgResp?.ok && cfgResp.data?.active) {
    const remoteActive = stripSecretsAndUnknownFields(cfgResp.data.active);
    state.appliedConfig = remoteActive;
    state.savedConfig = cfgResp.data.saved ? stripSecretsAndUnknownFields(cfgResp.data.saved) : null;
    state.syncUncertain = false;

    const currentDeviceId = state.deviceInfo?.deviceId || null;
    const setupRequired = shouldAutoOpenSetupWizard(state.setupStatus, state.capabilities);

    const decision = evaluateConnectionSyncDecision({
      draftConfig: state.draftConfig,
      initialConfig: state.initialConfig,
      lastSyncedConfig: state.lastSyncedConfig,
      lastDeviceId: state.lastDeviceId,
      currentDeviceId,
      remoteActiveConfig: remoteActive,
      userModifiedFields: state.userModifiedFields,
      setupRequired,
    });

    if (decision.action === 'open_setup_wizard') {
      state.draftConfig = cloneConfig(remoteActive);
      state.lastSyncedConfig = cloneConfig(remoteActive);
      state.lastDeviceId = currentDeviceId;
      state.userModifiedFields.clear();
      state.conflictSuspended = false;
      renderAll();
      if (autoOpenWizard && setupWizard) {
        setupWizard.open({ resuming: false });
      }
      return;
    }

    if (decision.action === 'prompt_conflict' && conflictDialog) {
      state.conflictSuspended = true;
      renderAll();
      conflictDialog.open({
        diffs: decision.diffs,
        deviceChanged: decision.deviceChanged,
        onKeepDevice: () => {
          state.draftConfig = cloneConfig(remoteActive);
          state.lastSyncedConfig = cloneConfig(remoteActive);
          state.lastDeviceId = currentDeviceId;
          state.userModifiedFields.clear();
          state.conflictSuspended = false;
          showNotice('success', 'Réglages du CoreS3 chargés sur le PC.', 3500);
          renderAll();
        },
        onUsePc: () => {
          const { mergedConfig } = mergeLocalChangesOntoRemote({
            baseConfig: state.lastSyncedConfig || state.initialConfig,
            draftConfig: state.draftConfig,
            remoteConfig: remoteActive,
            modifiedFields: decision.effectiveModifiedFields,
            voiceCatalog: state.voiceCatalog,
          });
          state.draftConfig = mergedConfig;
          state.lastDeviceId = currentDeviceId;
          state.conflictSuspended = false;
          renderAll();
          configSync.scheduleApply({ immediate: true });
        },
        onCancel: () => {
          state.conflictSuspended = true;
          showNotice(
            'info',
            'Synchronisation automatique mise en pause. Tes réglages du PC et ceux du CoreS3 ont été conservés.',
            5000
          );
          renderAll();
        },
      });
      return;
    }

    // CAS 1, CAS 2, CAS 4 : chargement automatique sans aucune fenêtre
    state.draftConfig = cloneConfig(remoteActive);
    state.lastSyncedConfig = cloneConfig(remoteActive);
    state.lastDeviceId = currentDeviceId;
    state.userModifiedFields.clear();
    state.conflictSuspended = false;
  } else {
    state.syncUncertain = true;
  }
  renderAll();
}

async function handleConnectToggle() {
  if (!portCoordinator.canUseStudio()) {
    showNotice('warning', 'Port USB occupé par l’installation du firmware.', 4000);
    return;
  }
  if (state.connectionState === 'connected') {
    configSync.cancelPending();
    await serial.disconnect();
    showNotice('info', 'CoreS3 déconnecté.', 3500);
    return;
  }
  try {
    await serial.connect();
    await syncFromDevice();
    showNotice('success', 'CoreS3 connecté et configuration synchronisée.', 4000);
  } catch (err) {
    showNotice('error', err.message, 0);
  }
}

async function handleSaveConfig() {
  const check = validateConfig(state.draftConfig, state.voiceCatalog);
  if (!check.valid) {
    showNotice('error', check.errors.join(' '), 0);
    return false;
  }
  configSync.cancelPending();
  state.configBusy = true;
  renderChromeAll();
  try {
    const resp = await serial.saveConfig(state.draftConfig);
    if (!resp.ok || !resp.data?.persisted) {
      showNotice('error', resp.message || "Échec de l'enregistrement sur le CoreS3.", 0);
      return false;
    }
    state.syncUncertain = false;
    state.conflictSuspended = false;
    state.savedConfig = stripSecretsAndUnknownFields(resp.data.saved);
    state.appliedConfig = cloneConfig(state.savedConfig);
    state.draftConfig = cloneConfig(state.savedConfig);
    state.lastSyncedConfig = cloneConfig(state.savedConfig);
    state.userModifiedFields.clear();
    if (resp.data?.promptRequiresReboot) {
      state.promptRequiresReboot = true;
    }
    if (state.promptRequiresReboot) {
      showNotice(
        'warning',
        "Configuration enregistrée sur le CoreS3. Redémarre l'appareil pour activer les nouvelles instructions.",
        9000
      );
    } else {
      showNotice('success', 'Configuration enregistrée sur le CoreS3.', 4000);
    }
    renderAll();
    return true;
  } catch (err) {
    state.syncUncertain = true;
    showNotice('error', err.message, 0);
    renderChromeAll();
    return false;
  } finally {
    state.configBusy = false;
    renderChromeAll();
  }
}

async function executeRestoreConfig() {
  configSync.cancelPending();
  state.configBusy = true;
  renderChromeAll();
  try {
    const resp = await serial.restoreConfig();
    if (!resp.ok) {
      showNotice('error', resp.message || 'Impossible de restaurer la configuration.', 0);
      return;
    }
    state.syncUncertain = false;
    state.conflictSuspended = false;
    state.promptRequiresReboot = false;
    state.appliedConfig = stripSecretsAndUnknownFields(resp.data.active);
    state.savedConfig = cloneConfig(state.appliedConfig);
    state.draftConfig = cloneConfig(state.appliedConfig);
    state.lastSyncedConfig = cloneConfig(state.appliedConfig);
    state.userModifiedFields.clear();
    try {
      const statusResp = await serial.getStatus();
      if (statusResp?.ok) {
        const normalizedProv = normalizeProvider(statusResp.data?.provider);
        state.deviceStatus = {
          ...statusResp.data,
          ...(normalizedProv ? { provider: normalizedProv } : {}),
        };
      }
    } catch {
      // Le prochain événement status_changed complétera l'état
    }
    showNotice('success', 'Derniers réglages enregistrés restaurés.', 4000);
    renderAll();
  } catch (err) {
    state.syncUncertain = true;
    showNotice('error', err.message, 0);
    renderChromeAll();
  } finally {
    state.configBusy = false;
    renderChromeAll();
  }
}

function handleRestoreConfig() {
  const actions = computeConfigActionStates({
    connected: state.connectionState === 'connected',
    draftConfig: state.draftConfig,
    appliedConfig: state.appliedConfig,
    savedConfig: state.savedConfig,
    syncUncertain: state.syncUncertain,
    syncPhase: state.syncState?.phase || 'idle',
  });
  if (!actions.canRestore) return;

  if (actions.hasUnsavedChanges && simpleView) {
    simpleView.openConfirm({
      title: 'Restaurer les réglages enregistrés',
      message:
        'Des modifications non enregistrées vont être remplacées par la dernière configuration enregistrée sur le CoreS3.',
      confirmLabel: 'Restaurer',
      cancelLabel: 'Annuler',
      onConfirm: () => executeRestoreConfig(),
    });
    return;
  }

  executeRestoreConfig();
}

async function handleResetDefaults() {
  const prev = cloneConfig(state.draftConfig);
  const def = createDefaultConfig();
  state.draftConfig = def;
  recordUserModification(prev, def);
  renderAll();
  if (state.connectionState === 'connected') {
    configSync.scheduleApply({ immediate: true });
  } else {
    showNotice('info', 'Valeurs par défaut chargées sur le PC.', 3500);
  }
}

// --- Opérations de configuration Wi-Fi, clés API et réinitialisation (v0.4.0) ---

async function runWifiScan() {
  if (!state.capabilities?.supportsWifiScan) {
    return { ok: false, message: 'Ce firmware ne supporte pas le scan Wi-Fi.' };
  }
  state.wifiScanning = true;
  renderAll();
  try {
    const resp = await serial.scanWifi();
    if (!resp.ok) {
      state.wifiScanning = false;
      renderAll();
      return { ok: false, error: resp.error, message: resp.message };
    }
    return await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pendingWifiScanResolve) {
          pendingWifiScanResolve = null;
          state.wifiScanning = false;
          renderAll();
          resolve({ ok: false, message: 'Délai dépassé lors de la recherche Wi-Fi.' });
        }
      }, 12000);
      pendingWifiScanResolve = (data) => {
        clearTimeout(timer);
        resolve(data);
      };
    });
  } catch (err) {
    state.wifiScanning = false;
    renderAll();
    return { ok: false, message: err.message };
  }
}

async function runConfigureWifi({ ssid, password }) {
  if (!state.capabilities?.supportsProvisioning) {
    showNotice('error', 'Mets à jour le firmware du CoreS3 pour configurer le Wi-Fi ici.', 0);
    return { ok: false, message: 'Non supporté par ce firmware.' };
  }
  state.wifiTesting = true;
  renderAll();
  try {
    const resp = await serial.configureWifi({ ssid, password });
    if (!resp.ok) {
      state.wifiTesting = false;
      renderAll();
      const msg = mapWifiErrorToFrench(resp.error, resp.message);
      showNotice(resp.error === 'AUTH_REQUIRED' ? 'warning' : 'error', msg, resp.error === 'AUTH_REQUIRED' ? 8000 : 0);
      return { ok: false, code: resp.error, message: msg };
    }
    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pendingWifiTestResolve) {
          pendingWifiTestResolve = null;
          state.wifiTesting = false;
          renderAll();
          resolve({ ok: false, code: 'WIFI_CONNECT_FAILED', message: 'Délai dépassé lors de la connexion Wi-Fi.' });
        }
      }, 16000);
      pendingWifiTestResolve = (data) => {
        clearTimeout(timer);
        resolve(data);
      };
    });
    if (result.ok) {
      const st = await serial.getSetupStatus().catch(() => null);
      if (st?.ok) state.setupStatus = st.data;
      showNotice('success', 'Ton CoreS3 est connecté au Wi-Fi.', 4000);
    } else {
      showNotice('error', mapWifiErrorToFrench(result.code, result.message), 0);
    }
    renderAll();
    return result;
  } catch (err) {
    state.wifiTesting = false;
    renderAll();
    showNotice('error', err.message, 0);
    return { ok: false, message: err.message };
  }
}

async function runProviderOperation(mode, { provider, apiKey = '' }) {
  if (!state.capabilities?.supportsProviderTest) {
    showNotice('error', 'Mets à jour le firmware du CoreS3 pour gérer les clés API ici.', 0);
    return { ok: false, message: 'Non supporté par ce firmware.' };
  }
  state.providerTesting = provider;
  state.providerTestStatus[provider] = 'Vérification en cours…';
  renderAll();
  try {
    const resp =
      mode === 'configure'
        ? await serial.configureProvider({ provider, apiKey })
        : await serial.testProvider({ provider, apiKey });
    if (!resp.ok) {
      state.providerTesting = null;
      const msg = mapProviderErrorToFrench(resp.error, resp.message);
      state.providerTestStatus[provider] = msg;
      renderAll();
      showNotice(resp.error === 'AUTH_REQUIRED' ? 'warning' : 'error', msg, resp.error === 'AUTH_REQUIRED' ? 8000 : 0);
      return { ok: false, code: resp.error, message: msg };
    }
    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pendingProviderTestResolve) {
          pendingProviderTestResolve = null;
          state.providerTesting = null;
          renderAll();
          resolve({ ok: false, code: 'NETWORK_ERROR', message: 'Délai dépassé lors de la vérification du service IA.' });
        }
      }, 15000);
      pendingProviderTestResolve = (data) => {
        clearTimeout(timer);
        resolve(data);
      };
    });
    if (result.ok) {
      const [st, capsResp, statusResp] = await Promise.all([
        serial.getSetupStatus().catch(() => null),
        serial.getCapabilities().catch(() => null),
        serial.getStatus().catch(() => null),
      ]);
      if (st?.ok) state.setupStatus = st.data;
      if (capsResp?.ok) state.capabilities = capsResp.data;
      if (statusResp?.ok) state.deviceStatus = { ...(state.deviceStatus || {}), ...statusResp.data };
      showNotice('success', result.message || 'Service IA validé.', 4000);
    } else {
      showNotice('error', mapProviderErrorToFrench(result.code, result.message), 0);
    }
    renderAll();
    return result;
  } catch (err) {
    state.providerTesting = null;
    renderAll();
    showNotice('error', err.message, 0);
    return { ok: false, message: err.message };
  }
}

async function runClearProvider(provider) {
  if (!state.capabilities?.supportsCredentialReset) return;
  try {
    const resp = await serial.clearProvider(provider);
    if (!resp.ok) {
      const msg = mapProviderErrorToFrench(resp.error, resp.message);
      showNotice(resp.error === 'AUTH_REQUIRED' ? 'warning' : 'error', msg, resp.error === 'AUTH_REQUIRED' ? 8000 : 0);
      return;
    }
    delete state.providerTestStatus[provider];
    state.setupStatus = resp.data;
    const [capsResp, statusResp] = await Promise.all([
      serial.getCapabilities().catch(() => null),
      serial.getStatus().catch(() => null),
    ]);
    if (capsResp?.ok) state.capabilities = capsResp.data;
    if (statusResp?.ok) state.deviceStatus = { ...(state.deviceStatus || {}), ...statusResp.data };
    showNotice('info', `Clé ${provider === 'openai' ? 'OpenAI' : 'Gemini'} supprimée du CoreS3.`, 4000);
    renderAll();
  } catch (err) {
    showNotice('error', err.message, 0);
  }
}

async function runResetAssistantOnDevice() {
  try {
    const resp = await serial.resetDefaults(true);
    if (!resp.ok) {
      showNotice('error', resp.message || 'Impossible de réinitialiser les réglages.', 0);
      return;
    }
    const active = stripSecretsAndUnknownFields(resp.data.active);
    state.draftConfig = cloneConfig(active);
    state.appliedConfig = cloneConfig(active);
    state.savedConfig = cloneConfig(active);
    state.lastSyncedConfig = cloneConfig(active);
    state.userModifiedFields.clear();
    showNotice('success', 'Réglages de l’assistant restaurés aux valeurs d’origine.', 4000);
    renderAll();
  } catch (err) {
    showNotice('error', err.message, 0);
  }
}

async function runClearCredentialsOnDevice({ includeConfig = false } = {}) {
  if (!state.capabilities?.supportsCredentialReset) return;
  try {
    const resp = await serial.clearCredentials({ includeConfig });
    if (!resp.ok) {
      const msg = mapWifiErrorToFrench(resp.error, resp.message);
      showNotice(resp.error === 'AUTH_REQUIRED' ? 'warning' : 'error', msg, resp.error === 'AUTH_REQUIRED' ? 8000 : 0);
      return;
    }
    state.setupStatus = resp.data;
    state.providerTestStatus = {};
    await syncFromDevice({ autoOpenWizard: false });
    showNotice(
      'info',
      includeConfig
        ? 'Toutes les données de VoiceKit Studio ont été réinitialisées sur le CoreS3.'
        : 'Identifiants Wi-Fi et clés API supprimés du CoreS3.',
      5000
    );
  } catch (err) {
    showNotice('error', err.message, 0);
  }
}

async function handleTestVoice(overrideVoice = null) {
  await voicePreview.listen({
    text: state.testPhrase,
    overrideVoice,
  });
}

async function handleStopImmediate() {
  voicePreview.cancel('Lecture interrompue.');
  try {
    await serial.stop();
    showNotice('warning', 'Interruption transmise au CoreS3.', 3500);
  } catch (err) {
    showNotice('error', err.message, 0);
  }
}

async function handleContextualMainButton() {
  const spec = getContextualButtonSpec({
    connected: state.connectionState === 'connected' && !state.flashingActive,
    deviceStatus: state.deviceStatus,
    voicePreviewPhase: state.voicePreviewPhase,
  });
  if (!spec.enabled || !spec.action) return;

  try {
    if (spec.action === 'start_capture') {
      const r = await serial.startCapture();
      if (!r.ok) showNotice('error', r.message || 'Impossible de démarrer la capture.', 0);
    } else if (spec.action === 'finish_capture') {
      const r = await serial.finishCapture();
      if (!r.ok) showNotice('error', r.message || 'Impossible de terminer la capture.', 0);
    } else if (spec.action === 'stop') {
      await handleStopImmediate();
    }
  } catch (err) {
    showNotice('error', err.message, 0);
  }
}

function downloadTextFile(filename, content, mime = 'application/json') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function loadProfileByIndex(idx) {
  const item = state.profilesManager.getAllProfiles()[idx];
  if (!item) return;
  const prev = cloneConfig(state.draftConfig);
  const { nextConfig, voiceAdapted } = buildDraftFromProfile(item.config, state.voiceCatalog);
  state.draftConfig = nextConfig;
  recordUserModification(prev, nextConfig);
  const msg = voiceAdapted
    ? `Profil « ${item.config.profileName} » chargé (voix adaptée à ${nextConfig.voice}).`
    : `Profil « ${item.config.profileName} » chargé.`;
  showNotice('info', msg, 4000);
  renderAll();
  if (state.connectionState === 'connected') {
    configSync.scheduleApply({ immediate: true });
  }
}

async function openFirmwareDialogLazy() {
  try {
    if (!firmwareDialogController) {
      const { createFirmwareDialogController } = await import('./firmware/firmwareDialog.js');
      firmwareDialogController = createFirmwareDialogController({
        dialogEl: document.getElementById('firmware-dialog'),
        coordinator: portCoordinator,
        serialClient: serial,
        getAppState: () => state,
        onStopVoice: () => handleStopImmediate(),
        onCancelSync: () => configSync.cancelPending(),
        onExportBackup: () => {
          const json = state.profilesManager.exportProfileJson(state.draftConfig);
          downloadTextFile(
            `voicekit-backup-${state.draftConfig.profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`,
            json
          );
          showNotice('success', 'Sauvegarde exportable téléchargée (hors secrets).', 4000);
        },
        onReconnectAfterFlash: async (port) => {
          const info = port ? await serial.connectWithPort(port) : await serial.connect();
          await syncFromDevice({ autoOpenWizard: false });
          return info;
        },
        onRecheckConnectedVersion: async () => {
          await syncFromDevice({ autoOpenWizard: false });
        },
        onOpenSetupWizard: () => {
          if (setupWizard) setupWizard.open({ resuming: false });
        },
      });
    }
    await firmwareDialogController.open();
  } catch (err) {
    showNotice('error', `Impossible d’ouvrir le flasheur : ${err.message}`, 0);
  }
}

function bindEvents() {
  document.getElementById('btn-firmware')?.addEventListener('click', openFirmwareDialogLazy);
  document.getElementById('simple-btn-connect')?.addEventListener('click', handleConnectToggle);
  document.getElementById('simple-btn-save')?.addEventListener('click', handleSaveConfig);
  document.getElementById('simple-btn-restore')?.addEventListener('click', handleRestoreConfig);
  document.getElementById('simple-btn-retry')?.addEventListener('click', () => configSync.retry());
  document.getElementById('simple-voice-btn')?.addEventListener('click', handleContextualMainButton);
  document.getElementById('simple-device')?.addEventListener('click', handleContextualMainButton);

  // Import de profil JSON
  document.getElementById('hidden-import-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = state.profilesManager.importProfileJson(text);
      state.profilesManager.addCustomProfile(imported);
      const prev = cloneConfig(state.draftConfig);
      state.draftConfig = cloneConfig(imported);
      recordUserModification(prev, state.draftConfig);
      showNotice('success', `Profil « ${imported.profileName} » importé sur ce PC (sans secrets).`, 4500);
      renderAll();
      if (state.connectionState === 'connected') {
        configSync.scheduleApply({ immediate: true });
      }
    } catch (err) {
      showNotice('error', err.message, 0);
    }
  });
}

async function init() {
  simpleView = createSimpleView({
    actions: {
      setSimpleTab: (tabId) => {
        state.simpleTab = tabId;
        renderAll();
      },
      setSimpleNotice: (msg, tone = 'info') => {
        showNotice(tone, msg, tone === 'error' ? 0 : 4000);
      },
      openFirmwareDialog: openFirmwareDialogLazy,
      replaceDraftConfig: (nextCfg, notice = '', tone = 'info') => {
        const check = validateConfig(nextCfg, state.voiceCatalog);
        if (!check.valid) {
          showNotice('error', check.errors.join(' '), 0);
          return;
        }
        const prev = cloneConfig(state.draftConfig);
        state.draftConfig = cloneConfig(nextCfg);
        recordUserModification(prev, state.draftConfig);
        if (notice) showNotice(tone, notice, 4000);
        renderAll();
        if (state.connectionState === 'connected') {
          configSync.scheduleApply({ immediate: true });
        }
      },
      updateDraftField: (field, value, opts = {}) => {
        const prev = cloneConfig(state.draftConfig);
        const candidate = cloneConfig(state.draftConfig);
        candidate[field] = value;
        if (opts.alsoUnmute) candidate.muted = false;
        const check = validateConfig(candidate, state.voiceCatalog);
        if (!check.valid) {
          showNotice('error', check.errors.join(' '), 0);
          return;
        }
        state.draftConfig = candidate;
        recordUserModification(prev, candidate);
        if (opts.notice) {
          showNotice('info', opts.notice, 3500);
        }
        renderAll();
        if (state.connectionState === 'connected') {
          configSync.scheduleApply({ debounceMs: field === 'volume' ? 120 : 180 });
        }
      },
      updateMicField: (micKey, val) => {
        const prev = cloneConfig(state.draftConfig);
        const candidate = cloneConfig(state.draftConfig);
        candidate.mic[micKey] = val;
        const check = validateConfig(candidate, state.voiceCatalog);
        if (!check.valid) {
          showNotice('error', check.errors.join(' '), 0);
          return;
        }
        state.draftConfig = candidate;
        recordUserModification(prev, candidate);
        renderAll();
        if (state.connectionState === 'connected') {
          configSync.scheduleApply({ debounceMs: 250 });
        }
      },
      setTestPhrase: (phrase) => {
        if (phrase) state.testPhrase = phrase;
        renderAll();
      },
      testVoice: () => handleTestVoice(),
      testTone: async () => {
        try {
          const r = await serial.testTone();
          if (!r.ok) showNotice('error', r.message || 'Impossible de jouer le test sonore.', 0);
          else showNotice('info', 'Bip matériel joué sur le CoreS3.', 3000);
        } catch (err) {
          showNotice('error', err.message, 0);
        }
      },
      stopImmediate: () => handleStopImmediate(),
      resetMicDefaults: () => {
        const prev = cloneConfig(state.draftConfig);
        state.draftConfig.mic = { ...RECOMMENDED_MIC_CONFIG };
        recordUserModification(prev, state.draftConfig);
        showNotice('info', 'Valeurs microphone recommandées chargées.', 3500);
        renderAll();
        if (state.connectionState === 'connected') {
          configSync.scheduleApply({ immediate: true });
        }
      },
      resetSilenceFiltering: () => {
        const prev = cloneConfig(state.draftConfig);
        state.draftConfig.mic = applyNormalSilenceFiltering(state.draftConfig.mic);
        recordUserModification(prev, state.draftConfig);
        showNotice('info', 'Filtrage du silence réglé sur normal.', 3500);
        renderAll();
        if (state.connectionState === 'connected') {
          configSync.scheduleApply({ immediate: true });
        }
      },
      restoreConfig: () => handleRestoreConfig(),
      resetToDefaults: () => handleResetDefaults(),
      loadProfileByIndex,
      createCustomProfile: (name, description) => {
        try {
          const copy = cloneConfig(state.draftConfig);
          copy.profileName = name;
          if (description) copy.role = description;
          state.profilesManager.addCustomProfile(copy);
          state.draftConfig.profileName = copy.profileName;
          if (description) state.draftConfig.role = description;
          showNotice('success', `Profil « ${copy.profileName} » créé sur ce PC.`, 4000);
          renderAll();
          return '';
        } catch (err) {
          return err.message || 'Impossible de créer le profil.';
        }
      },
      updateCustomProfileFromDraft: (customIdx) => {
        try {
          const all = state.profilesManager.getAllProfiles();
          const target = all.find((p) => p.id === `custom-${customIdx}`);
          const copy = cloneConfig(state.draftConfig);
          if (target) copy.profileName = target.config.profileName;
          state.profilesManager.updateCustomProfile(customIdx, copy);
          showNotice('success', `Profil « ${copy.profileName} » mis à jour sur ce PC.`, 4000);
          renderAll();
        } catch (err) {
          showNotice('error', err.message, 0);
        }
      },
      duplicateProfile: (idx) => {
        const item = state.profilesManager.getAllProfiles()[idx];
        if (!item) return;
        try {
          const copy = state.profilesManager.duplicateProfile(item.config);
          showNotice('success', `Profil dupliqué : « ${copy.profileName} ».`, 4000);
          renderAll();
        } catch (err) {
          showNotice('error', err.message, 0);
        }
      },
      renameCustomProfile: (customIdx, newName, newDescription) => {
        try {
          const renamed = state.profilesManager.renameCustomProfile(customIdx, newName);
          if (newDescription !== undefined) {
            const updated = { ...cloneConfig(renamed), role: newDescription };
            state.profilesManager.updateCustomProfile(customIdx, updated);
          }
          showNotice('success', `Profil renommé en « ${newName} ».`, 3500);
          renderAll();
          return '';
        } catch (err) {
          return err.message || 'Impossible de renommer le profil.';
        }
      },
      deleteCustomProfile: (customIdx) => {
        state.profilesManager.deleteCustomProfile(customIdx);
        showNotice('info', 'Profil personnalisé supprimé de ce PC.', 3500);
        renderAll();
      },
      exportProfileByIndex: (idx) => {
        const item = state.profilesManager.getAllProfiles()[idx];
        if (!item) return;
        const json = state.profilesManager.exportProfileJson(item.config);
        downloadTextFile(`${item.config.profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, json);
      },
      toggleConnect: () => handleConnectToggle(),
      refreshFromDevice: async () => {
        try {
          await syncFromDevice();
          showNotice('success', 'Informations actualisées depuis le CoreS3.', 3500);
        } catch (err) {
          showNotice('error', err.message, 0);
        }
      },
      refreshDiagnostics: async () => {
        try {
          const r = await serial.getDiagnostics();
          if (r.ok) {
            state.diagnosticsManager.setMetrics(r.data);
            renderAll();
          }
        } catch (err) {
          showNotice('error', err.message, 0);
        }
      },
      copyDiagnostics: async () => {
        const report = state.diagnosticsManager.buildExportReport({
          connectionState: state.connectionState,
          deviceInfo: state.deviceInfo,
          activeConfig: state.appliedConfig,
        });
        try {
          await navigator.clipboard.writeText(report);
          showNotice('success', 'Rapport de diagnostic copié dans le presse-papiers.', 3500);
        } catch {
          showNotice('warning', 'Impossible de copier automatiquement. Utilise Exporter le diagnostic.', 5000);
        }
      },
      exportDiagnostics: () => {
        const report = state.diagnosticsManager.buildExportReport({
          connectionState: state.connectionState,
          deviceInfo: state.deviceInfo,
          activeConfig: state.appliedConfig,
        });
        downloadTextFile(`voicekit-studio-diagnostics-${Date.now()}.json`, report);
      },
      setLogFilter: (level) => {
        state.logFilter = level;
        renderAll();
      },
      clearLogs: () => {
        state.diagnosticsManager.clearLogs();
        renderAll();
      },
      importProfile: () => {
        document.getElementById('hidden-import-input')?.click();
      },
      exportCurrentProfile: () => {
        const json = state.profilesManager.exportProfileJson(state.draftConfig);
        downloadTextFile(`${state.draftConfig.profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, json);
      },
      openSetupWizard: () => {
        if (setupWizard) setupWizard.open({ resuming: true });
      },
      scanWifi: () => runWifiScan(),
      configureWifi: async ({ ssid, password }) => {
        const res = await runConfigureWifi({ ssid, password });
        return Boolean(res?.ok);
      },
      testProviderKey: (provider) => runProviderOperation('test', { provider }),
      configureProviderKey: async ({ provider, apiKey }) => {
        const res = await runProviderOperation('configure', { provider, apiKey });
        return Boolean(res?.ok);
      },
      clearProviderKey: (provider) => runClearProvider(provider),
      resetAssistantOnDevice: () => runResetAssistantOnDevice(),
      clearCredentialsOnDevice: (opts) => runClearCredentialsOnDevice(opts),
    },
  });

  conflictDialog = createConfigConflictDialog(document.getElementById('sync-conflict-dialog'));
  setupWizard = createSetupWizard({
    dialogEl: document.getElementById('setup-wizard-dialog'),
    getAppState: () => state,
    onScanWifi: () => runWifiScan(),
    onConfigureWifi: (opts) => runConfigureWifi(opts),
    onConfigureProvider: (opts) => runProviderOperation('configure', opts),
    onSelectProfile: (idx) => loadProfileByIndex(idx),
    onChangeLanguage: (lang) => {
      const prev = cloneConfig(state.draftConfig);
      state.draftConfig.language = lang;
      recordUserModification(prev, state.draftConfig);
      renderAll();
      if (state.connectionState === 'connected') configSync.scheduleApply({ immediate: true });
    },
    onChangeVoice: (voice) => {
      const prev = cloneConfig(state.draftConfig);
      state.draftConfig.voice = voice;
      recordUserModification(prev, state.draftConfig);
      renderAll();
      if (state.connectionState === 'connected') configSync.scheduleApply({ immediate: true });
    },
    onPreviewVoice: () => handleTestVoice(),
    onToggleTalk: () => handleContextualMainButton(),
    onSaveConfig: () => handleSaveConfig(),
    onRefreshSetupStatus: async () => {
      try {
        const r = await serial.getSetupStatus();
        if (r?.ok) {
          state.setupStatus = r.data;
          return r.data;
        }
      } catch {
        // ignore
      }
      return state.setupStatus;
    },
  });

  bindEvents();
  await state.profilesManager.loadBuiltInProfiles();
  if (!serial.isSupported()) {
    showNotice(
      'warning',
      'Web Serial API non détectée. Ouvre http://127.0.0.1:3000 dans Google Chrome ou Microsoft Edge sur PC.',
      0
    );
  }
  renderAll();
}

init();
