/**
 * Contrôleur principal de VoiceKit-Studio v0.2.0.1 (Modes Simple & Expert partagés).
 */

import {
  DEFAULT_VOICE_CATALOG,
  RECOMMENDED_MIC_CONFIG,
  cloneConfig,
  computeConfigActionStates,
  configsEqual,
  createDefaultConfig,
  getContextualButtonSpec,
  getDefaultVoiceForProvider,
  isVoiceCompatible,
  normalizeProvider,
  stripSecretsAndUnknownFields,
  validateConfig,
} from './configuration.js';
import { createDiagnosticsManager } from './diagnostics.js';
import { createProfilesManager } from './profiles.js';
import { createSerialClient } from './serialClient.js';
import {
  applyNormalSilenceFiltering,
  buildDraftFromProfile,
} from './simple/profileHelper.js';
import { createSimpleView } from './simple/simpleView.js';
import { renderActiveTab, renderChrome } from './ui.js';
import { createVoicePreviewController } from './voicePreview.js';

const UI_MODE_STORAGE_KEY = 'voicekit_studio_ui_mode_v1';
const DEFAULT_TEST_PHRASE =
  "Bonjour Philippe, je suis votre assistant vocal. Comment puis-je vous aider aujourd'hui ?";

function loadSavedUiMode() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(UI_MODE_STORAGE_KEY) : null;
    if (raw === 'expert' || raw === 'simple') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'simple';
}

function saveUiMode(mode) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // Ignore storage errors
  }
}

const state = {
  uiMode: loadSavedUiMode(),
  simpleTab: 'conversation',
  simpleNotice: '',
  simpleNoticeTone: 'info',
  hasLocalOfflineDraft: false,
  activeTab: 'dashboard',
  connectionState: 'disconnected',
  deviceInfo: null,
  capabilities: null,
  deviceStatus: null,
  draftConfig: createDefaultConfig(),
  appliedConfig: null,
  savedConfig: null,
  syncUncertain: false,
  promptRequiresReboot: false,
  configBusy: false,
  voicePreviewPhase: 'idle',
  voiceCatalog: cloneConfig(DEFAULT_VOICE_CATALOG),
  voiceGenderFilter: 'all',
  logFilter: 'all',
  testPhrase: DEFAULT_TEST_PHRASE,
  hasTestedConversation: false,
  diagnosticsManager: createDiagnosticsManager(),
  profilesManager: createProfilesManager(),
};

let volumeDebounceTimer = null;
let alertTimer = null;
let simpleView = null;

function applyUiModeDom() {
  const isSimple = state.uiMode === 'simple';
  document.body.classList.toggle('mode-simple', isSimple);
  const simpleShell = document.getElementById('simple-shell');
  const expertShell = document.getElementById('expert-shell');
  if (simpleShell) simpleShell.hidden = !isSimple;
  if (expertShell) expertShell.hidden = isSimple;

  const expBtnSimple = document.getElementById('expert-btn-simple');
  const expBtnExpert = document.getElementById('expert-btn-expert');
  if (expBtnSimple) expBtnSimple.setAttribute('aria-pressed', String(isSimple));
  if (expBtnExpert) expBtnExpert.setAttribute('aria-pressed', String(!isSimple));
}

function setUiMode(nextMode) {
  const canonical = nextMode === 'expert' ? 'expert' : 'simple';
  if (state.uiMode === canonical) return;
  if (simpleView) simpleView.closeEditor();
  state.uiMode = canonical;
  saveUiMode(canonical);
  applyUiModeDom();
  renderAll();
}

function showAlert(type, message, durationMs = 5000) {
  state.simpleNotice = message || '';
  state.simpleNoticeTone = type || 'info';
  if (simpleView && state.uiMode === 'simple') {
    simpleView.renderChromeOnly(state);
  }
  const banner = document.getElementById('alert-banner');
  if (!banner) return;
  banner.textContent = message;
  banner.className = `alert ${type}`;
  if (alertTimer) clearTimeout(alertTimer);
  if (durationMs > 0) {
    alertTimer = setTimeout(() => {
      banner.className = 'alert hidden';
    }, durationMs);
  }
}

function renderAll() {
  renderChrome(state);
  renderActiveTab(state);
  if (simpleView) {
    simpleView.render(state);
  }
}

function renderChromeAll() {
  renderChrome(state);
  if (simpleView) {
    simpleView.renderChromeOnly(state);
  }
}

const serial = createSerialClient({
  onConnectionChange: ({ connectionState, statusMessage, deviceInfo }) => {
    state.connectionState = connectionState;
    state.deviceInfo = deviceInfo;
    if (connectionState === 'disconnected') {
      state.deviceStatus = null;
      state.appliedConfig = null;
      state.savedConfig = null;
      state.syncUncertain = false;
      state.promptRequiresReboot = false;
      state.configBusy = false;
      voicePreview.cancel('CoreS3 déconnecté.');
    }
    state.diagnosticsManager.addLog(
      connectionState === 'connected' ? 'info' : 'warn',
      'USB',
      statusMessage
    );
    renderAll();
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
        if (state.activeTab === 'audio' || state.activeTab === 'interaction' || state.activeTab === 'ai') {
          renderActiveTab(state);
        }
        if (simpleView && (state.simpleTab === 'audio' || state.simpleTab === 'connection')) {
          simpleView.render(state);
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
          showAlert('success', `Configuration appliquée sur le CoreS3 (${data.voice}).`);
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
        state.hasTestedConversation = true;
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
        if (state.activeTab === 'diagnostics') renderActiveTab(state);
        if (simpleView && state.simpleTab === 'advanced') simpleView.render(state);
        break;
      case 'error':
        state.diagnosticsManager.addLog('error', data.code || 'CoreS3', data.message || 'Erreur inconnue.');
        showAlert('error', data.message || 'Erreur signalée par le CoreS3.', 8000);
        renderAll();
        break;
    }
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
      state.simpleNotice = 'Lecture vocale terminée sur le CoreS3.';
      state.simpleNoticeTone = 'info';
    }
    renderChromeAll();
    if (state.activeTab === 'voice') {
      renderActiveTab(state);
    }
    if (simpleView && (state.simpleTab === 'conversation' || state.simpleTab === 'audio')) {
      simpleView.render(state);
    }
  },
  onAlert: (type, message, durationMs) => showAlert(type, message, durationMs),
});

async function syncFromDevice() {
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

  if (cfgResp?.ok && cfgResp.data?.active) {
    const remoteActive = stripSecretsAndUnknownFields(cfgResp.data.active);
    state.appliedConfig = remoteActive;
    state.savedConfig = cfgResp.data.saved ? stripSecretsAndUnknownFields(cfgResp.data.saved) : null;
    state.syncUncertain = false;

    // Protéger les modifications locales préparées hors connexion sans écrasement silencieux
    if (state.hasLocalOfflineDraft && !configsEqual(state.draftConfig, remoteActive)) {
      const keepLocal = window.confirm(
        'Des réglages préparés hors connexion diffèrent de la configuration active du CoreS3.\n\nOK = conserver tes modifications locales en attente (prêtes à Essayer / Enregistrer)\nAnnuler = charger la configuration actuelle du CoreS3'
      );
      if (!keepLocal) {
        state.draftConfig = cloneConfig(remoteActive);
      }
      state.hasLocalOfflineDraft = false;
    } else {
      state.draftConfig = cloneConfig(remoteActive);
      state.hasLocalOfflineDraft = false;
    }
  } else {
    state.syncUncertain = true;
  }
  renderAll();
}

async function handleConnectToggle() {
  if (state.connectionState === 'connected') {
    await serial.disconnect();
    showAlert('info', 'CoreS3 déconnecté.');
    return;
  }
  try {
    await serial.connect();
    await syncFromDevice();
    showAlert('success', 'CoreS3 connecté et configuration synchronisée.');
  } catch (err) {
    showAlert('error', err.message, 8000);
  }
}

async function handleApplyConfig(partialPatch = null) {
  const payload = partialPatch || state.draftConfig;
  if (!partialPatch) {
    const check = validateConfig(state.draftConfig, state.voiceCatalog);
    if (!check.valid) {
      showAlert('error', check.errors.join(' '), 7000);
      return;
    }
    state.configBusy = true;
    renderChrome(state);
  }
  try {
    const resp = await serial.applyConfig(payload);
    if (!resp.ok) {
      showAlert('error', resp.message || resp.error || "Échec d'application.", 7000);
      return;
    }
    state.syncUncertain = false;
    if (resp.data?.active) {
      state.appliedConfig = stripSecretsAndUnknownFields(resp.data.active);
      if (!partialPatch) state.draftConfig = cloneConfig(state.appliedConfig);
    }
    if (resp.data?.promptRequiresReboot) {
      state.promptRequiresReboot = true;
    }
    if (!partialPatch) {
      if (resp.data?.promptRequiresReboot) {
        showAlert(
          'warning',
          'Réglages appliqués pour essai. Enregistre puis redémarre le CoreS3 pour activer les nouvelles instructions.',
          9000
        );
      } else if (resp.data?.async) {
        showAlert('info', 'Changement transmis au CoreS3, reconnexion en cours…');
      } else {
        showAlert('success', 'Réglages appliqués temporairement sur le CoreS3.');
      }
    }
    renderAll();
  } catch (err) {
    state.syncUncertain = true;
    showAlert('error', err.message, 7000);
    renderChrome(state);
  } finally {
    if (!partialPatch) {
      state.configBusy = false;
      renderChrome(state);
    }
  }
}

async function handleSaveConfig() {
  const check = validateConfig(state.draftConfig, state.voiceCatalog);
  if (!check.valid) {
    showAlert('error', check.errors.join(' '), 7000);
    return;
  }
  state.configBusy = true;
  renderChrome(state);
  try {
    const resp = await serial.saveConfig(state.draftConfig);
    if (!resp.ok || !resp.data?.persisted) {
      showAlert('error', resp.message || "Échec de l'enregistrement sur le CoreS3.", 7000);
      return;
    }
    state.syncUncertain = false;
    state.savedConfig = stripSecretsAndUnknownFields(resp.data.saved);
    state.appliedConfig = cloneConfig(state.savedConfig);
    state.draftConfig = cloneConfig(state.savedConfig);
    if (resp.data?.promptRequiresReboot) {
      state.promptRequiresReboot = true;
    }
    if (state.promptRequiresReboot) {
      showAlert(
        'warning',
        "Configuration enregistrée sur le CoreS3. Redémarre l'appareil pour activer les nouvelles instructions.",
        9000
      );
    } else {
      showAlert('success', 'Configuration enregistrée sur le CoreS3.');
    }
    renderAll();
  } catch (err) {
    state.syncUncertain = true;
    showAlert('error', err.message, 7000);
    renderChrome(state);
  } finally {
    state.configBusy = false;
    renderChrome(state);
  }
}

async function handleRestoreConfig() {
  const actions = computeConfigActionStates({
    connected: state.connectionState === 'connected',
    draftConfig: state.draftConfig,
    appliedConfig: state.appliedConfig,
    savedConfig: state.savedConfig,
    syncUncertain: state.syncUncertain,
  });

  if (actions.hasUnsavedChanges) {
    const confirmed = window.confirm(
      'Des modifications non enregistrées vont être perdues. Revenir aux derniers réglages enregistrés sur le CoreS3 ?'
    );
    if (!confirmed) return;
  }

  state.configBusy = true;
  renderChrome(state);
  try {
    const resp = await serial.restoreConfig();
    if (!resp.ok) {
      showAlert('error', resp.message || 'Impossible de restaurer la configuration.', 7000);
      return;
    }
    state.syncUncertain = false;
    state.appliedConfig = stripSecretsAndUnknownFields(resp.data.active);
    state.savedConfig = cloneConfig(state.appliedConfig);
    state.draftConfig = cloneConfig(state.appliedConfig);
    // Synchronise aussi la représentation temps réel du CoreS3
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
    showAlert('success', 'Derniers réglages enregistrés restaurés.');
    renderAll();
  } catch (err) {
    state.syncUncertain = true;
    showAlert('error', err.message, 7000);
    renderChrome(state);
  } finally {
    state.configBusy = false;
    renderChrome(state);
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
    showAlert('warning', 'Interruption transmise au CoreS3.');
  } catch (err) {
    showAlert('error', err.message);
  }
}

async function handleContextualMainButton() {
  const spec = getContextualButtonSpec({
    connected: state.connectionState === 'connected',
    deviceStatus: state.deviceStatus,
    voicePreviewPhase: state.voicePreviewPhase,
  });
  if (!spec.enabled || !spec.action) return;

  try {
    if (spec.action === 'start_capture') {
      const r = await serial.startCapture();
      if (!r.ok) showAlert('error', r.message || 'Impossible de démarrer la capture.');
    } else if (spec.action === 'finish_capture') {
      const r = await serial.finishCapture();
      if (!r.ok) showAlert('error', r.message || 'Impossible de terminer la capture.');
    } else if (spec.action === 'stop') {
      await handleStopImmediate();
    }
  } catch (err) {
    showAlert('error', err.message);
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

function markOfflineDraftIfDisconnected() {
  if (state.connectionState !== 'connected') {
    state.hasLocalOfflineDraft = true;
  }
}

function loadProfileByIndex(idx) {
  const item = state.profilesManager.getAllProfiles()[idx];
  if (!item) return;
  const { nextConfig, voiceAdapted } = buildDraftFromProfile(item.config, state.voiceCatalog);
  state.draftConfig = nextConfig;
  markOfflineDraftIfDisconnected();
  const msg = voiceAdapted
    ? `Profil « ${item.config.profileName} » chargé (voix adaptée à ${nextConfig.voice}). Tes modifications sont prêtes à être essayées.`
    : `Profil « ${item.config.profileName} » chargé. Tes modifications sont prêtes à être essayées.`;
  showAlert('info', msg);
  renderAll();
}

function bindEvents() {
  // Sélecteurs de mode Simple / Expert (dans les deux en-têtes)
  document.getElementById('mode-btn-simple')?.addEventListener('click', () => setUiMode('simple'));
  document.getElementById('mode-btn-expert')?.addEventListener('click', () => setUiMode('expert'));
  document.getElementById('expert-btn-simple')?.addEventListener('click', () => setUiMode('simple'));
  document.getElementById('expert-btn-expert')?.addEventListener('click', () => setUiMode('expert'));

  // Commandes du Mode Simple (partagent exactement les mêmes handlers que le Mode Expert)
  document.getElementById('simple-btn-connect')?.addEventListener('click', handleConnectToggle);
  document.getElementById('simple-btn-try')?.addEventListener('click', () => handleApplyConfig());
  document.getElementById('simple-btn-save')?.addEventListener('click', handleSaveConfig);
  document.getElementById('simple-btn-restore')?.addEventListener('click', handleRestoreConfig);
  document.getElementById('simple-voice-btn')?.addEventListener('click', handleContextualMainButton);
  document.getElementById('simple-device')?.addEventListener('click', handleContextualMainButton);

  // Navigation (Mode Expert)
  document.getElementById('nav-menu').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (!btn) return;
    state.activeTab = btn.dataset.tab;
    renderActiveTab(state);
  });

  // Topbar
  document.getElementById('btn-connect').addEventListener('click', handleConnectToggle);
  document.getElementById('btn-try').addEventListener('click', () => handleApplyConfig());
  document.getElementById('btn-save').addEventListener('click', handleSaveConfig);
  document.getElementById('btn-restore').addEventListener('click', handleRestoreConfig);

  // Live CoreS3 single contextual button
  document.getElementById('cs3-main-btn').addEventListener('click', handleContextualMainButton);
  document.getElementById('btn-clear-mini-log').addEventListener('click', () => {
    state.diagnosticsManager.clearLogs();
    renderAll();
  });

  // Hidden file import
  document.getElementById('hidden-import-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = state.profilesManager.importProfileJson(text);
      state.profilesManager.addCustomProfile(imported);
      state.draftConfig = cloneConfig(imported);
      showAlert('success', `Profil « ${imported.profileName} » importé (sans secrets).`);
      renderAll();
    } catch (err) {
      showAlert('error', err.message, 8000);
    }
  });

  // View container delegated events
  const view = document.getElementById('view-container');

  view.addEventListener('input', (e) => {
    const target = e.target;
    if (target.id === 'test-voice-text') {
      state.testPhrase = target.value;
      return;
    }
    if (target.dataset.slider === 'volume') {
      const vol = Number(target.value);
      state.draftConfig.volume = vol;
      state.draftConfig.muted = false;
      markOfflineDraftIfDisconnected();
      const lbl = document.getElementById('lbl-volume-val');
      if (lbl) lbl.textContent = `${vol} %`;
      renderChromeAll();
      if (state.connectionState === 'connected') {
        if (volumeDebounceTimer) clearTimeout(volumeDebounceTimer);
        volumeDebounceTimer = setTimeout(() => {
          handleApplyConfig({ volume: state.draftConfig.volume, muted: false });
        }, 120);
      }
      return;
    }
    if (target.dataset.field) {
      state.draftConfig[target.dataset.field] = target.value;
      markOfflineDraftIfDisconnected();
      renderChromeAll();
      if (target.dataset.field === 'systemPrompt') {
        const preview = view.querySelector('.prompt-preview');
        if (preview) renderActiveTab(state);
      }
      return;
    }
    if (target.dataset.micField) {
      const val = Number(target.value);
      if (Number.isFinite(val)) {
        state.draftConfig.mic[target.dataset.micField] = Math.round(val);
        markOfflineDraftIfDisconnected();
        renderChromeAll();
      }
    }
  });

  view.addEventListener('change', (e) => {
    const target = e.target;
    if (target.dataset.field) {
      state.draftConfig[target.dataset.field] = target.value;
      renderAll();
    }
  });

  view.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
      case 'connect':
        await handleConnectToggle();
        break;
      case 'read-config':
        try {
          await syncFromDevice();
          showAlert('success', 'Configuration relue depuis le CoreS3.');
        } catch (err) {
          showAlert('error', err.message);
        }
        break;
      case 'select-provider': {
        const nextProvider = normalizeProvider(btn.dataset.provider);
        if (!nextProvider) {
          showAlert('error', 'Fournisseur inconnu.');
          break;
        }
        state.draftConfig.provider = nextProvider;
        if (!isVoiceCompatible(nextProvider, state.draftConfig.voice, state.voiceCatalog)) {
          state.draftConfig.voice = getDefaultVoiceForProvider(nextProvider);
        }
        renderAll();
        break;
      }
      case 'filter-voice':
        state.voiceGenderFilter = btn.dataset.gender;
        renderActiveTab(state);
        break;
      case 'select-voice':
        state.draftConfig.voice = btn.dataset.voice;
        renderAll();
        break;
      case 'preview-voice':
        await handleTestVoice(btn.dataset.voice);
        break;
      case 'test-voice':
        await handleTestVoice();
        break;
      case 'test-tone':
        try {
          const r = await serial.testTone();
          if (!r.ok) showAlert('error', r.message || 'Impossible de jouer le test sonore.');
          else showAlert('info', 'Bip matériel joué sur le CoreS3.');
        } catch (err) {
          showAlert('error', err.message);
        }
        break;
      case 'toggle-mute':
        state.draftConfig.muted = !state.draftConfig.muted;
        renderAll();
        if (state.connectionState === 'connected') {
          await handleApplyConfig({ muted: state.draftConfig.muted });
        }
        break;
      case 'reset-mic-defaults':
        state.draftConfig.mic = { ...RECOMMENDED_MIC_CONFIG };
        renderAll();
        showAlert('info', 'Valeurs microphone recommandées chargées. Cliquez sur Essayer ou Enregistrer.');
        break;
      case 'stop':
        await handleStopImmediate();
        break;
      case 'load-profile': {
        const idx = Number(btn.dataset.profileIndex);
        const item = state.profilesManager.getAllProfiles()[idx];
        if (item) {
          state.draftConfig = cloneConfig(item.config);
          showAlert('info', `Profil « ${item.config.profileName} » chargé. Cliquez sur Essayer ou Enregistrer.`);
          renderAll();
        }
        break;
      }
      case 'duplicate-profile': {
        const idx = Number(btn.dataset.profileIndex);
        const item = state.profilesManager.getAllProfiles()[idx];
        if (item) {
          const copy = state.profilesManager.duplicateProfile(item.config);
          showAlert('success', `Profil dupliqué : « ${copy.profileName} ».`);
          renderActiveTab(state);
        }
        break;
      }
      case 'rename-profile': {
        const idx = Number(btn.dataset.profileIndex);
        const all = state.profilesManager.getAllProfiles();
        const item = all[idx];
        if (item && !item.builtIn) {
          const customIdx = Number(item.id.replace('custom-', ''));
          const newName = window.prompt('Nouveau nom du profil :', item.config.profileName);
          if (newName && newName.trim()) {
            state.profilesManager.renameCustomProfile(customIdx, newName.trim());
            renderActiveTab(state);
          }
        }
        break;
      }
      case 'delete-profile': {
        const idx = Number(btn.dataset.profileIndex);
        const all = state.profilesManager.getAllProfiles();
        const item = all[idx];
        if (item && !item.builtIn) {
          const customIdx = Number(item.id.replace('custom-', ''));
          state.profilesManager.deleteCustomProfile(customIdx);
          renderActiveTab(state);
        }
        break;
      }
      case 'export-profile': {
        const idx = Number(btn.dataset.profileIndex);
        const item = state.profilesManager.getAllProfiles()[idx];
        if (item) {
          const json = state.profilesManager.exportProfileJson(item.config);
          downloadTextFile(`${item.config.profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, json);
        }
        break;
      }
      case 'export-current-profile': {
        const json = state.profilesManager.exportProfileJson(state.draftConfig);
        downloadTextFile(`${state.draftConfig.profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, json);
        break;
      }
      case 'import-profile':
        document.getElementById('hidden-import-input').click();
        break;
      case 'save-as-custom': {
        const name = window.prompt('Nom du nouveau profil local :', state.draftConfig.profileName);
        if (name && name.trim()) {
          const copy = cloneConfig(state.draftConfig);
          copy.profileName = name.trim();
          state.profilesManager.addCustomProfile(copy);
          state.draftConfig.profileName = copy.profileName;
          showAlert('success', `Profil « ${copy.profileName} » sauvegardé localement.`);
          renderAll();
        }
        break;
      }
      case 'refresh-diagnostics':
        try {
          const r = await serial.getDiagnostics();
          if (r.ok) {
            state.diagnosticsManager.setMetrics(r.data);
            renderActiveTab(state);
          }
        } catch (err) {
          showAlert('error', err.message);
        }
        break;
      case 'copy-diagnostics': {
        const report = state.diagnosticsManager.buildExportReport({
          connectionState: state.connectionState,
          deviceInfo: state.deviceInfo,
          activeConfig: state.appliedConfig,
        });
        try {
          await navigator.clipboard.writeText(report);
          showAlert('success', 'Rapport de diagnostic copié dans le presse-papiers.');
        } catch {
          showAlert('warning', 'Impossible de copier automatiquement. Utilisez Exporter le rapport.');
        }
        break;
      }
      case 'export-diagnostics': {
        const report = state.diagnosticsManager.buildExportReport({
          connectionState: state.connectionState,
          deviceInfo: state.deviceInfo,
          activeConfig: state.appliedConfig,
        });
        downloadTextFile(`voicekit-studio-diagnostics-${Date.now()}.json`, report);
        break;
      }
      case 'filter-logs':
        state.logFilter = btn.dataset.level;
        renderActiveTab(state);
        break;
      case 'clear-logs':
        state.diagnosticsManager.clearLogs();
        renderAll();
        break;
    }
  });
}

async function init() {
  simpleView = createSimpleView({
    actions: {
      setUiMode,
      setSimpleTab: (tabId) => {
        state.simpleTab = tabId;
        if (simpleView) simpleView.render(state);
      },
      setSimpleNotice: (msg, tone = 'info') => {
        state.simpleNotice = msg;
        state.simpleNoticeTone = tone;
        renderChromeAll();
      },
      replaceDraftConfig: (nextCfg, notice = '', tone = 'info') => {
        const check = validateConfig(nextCfg, state.voiceCatalog);
        if (!check.valid) {
          showAlert('error', check.errors.join(' '), 7000);
          return;
        }
        state.draftConfig = cloneConfig(nextCfg);
        markOfflineDraftIfDisconnected();
        if (notice) showAlert(tone, notice);
        renderAll();
      },
      updateDraftField: (field, value, opts = {}) => {
        const candidate = cloneConfig(state.draftConfig);
        candidate[field] = value;
        if (opts.alsoUnmute) candidate.muted = false;
        const check = validateConfig(candidate, state.voiceCatalog);
        if (!check.valid) {
          showAlert('error', check.errors.join(' '), 7000);
          return;
        }
        state.draftConfig = candidate;
        markOfflineDraftIfDisconnected();
        if (opts.notice) {
          state.simpleNotice = opts.notice;
          state.simpleNoticeTone = 'info';
        }
        renderAll();
        if (opts.immediateAudioPatch && state.connectionState === 'connected') {
          handleApplyConfig(opts.immediateAudioPatch);
        }
      },
      updateMicField: (micKey, val) => {
        const candidate = cloneConfig(state.draftConfig);
        candidate.mic[micKey] = val;
        const check = validateConfig(candidate, state.voiceCatalog);
        if (!check.valid) {
          showAlert('error', check.errors.join(' '), 7000);
          return;
        }
        state.draftConfig = candidate;
        markOfflineDraftIfDisconnected();
        state.simpleNotice = 'Paramètre de capture mis à jour. Clique sur Essayer ou Enregistrer pour appliquer.';
        state.simpleNoticeTone = 'info';
        renderAll();
      },
      livePreviewVolume: (vol) => {
        if (state.connectionState !== 'connected') return;
        const clamped = Math.max(0, Math.min(100, Math.round(Number(vol))));
        state.draftConfig.volume = clamped;
        state.draftConfig.muted = false;
        handleApplyConfig({ volume: clamped, muted: false });
      },
      setTestPhrase: (phrase) => {
        if (phrase) state.testPhrase = phrase;
        renderAll();
      },
      testVoice: () => handleTestVoice(),
      testTone: async () => {
        try {
          const r = await serial.testTone();
          if (!r.ok) showAlert('error', r.message || 'Impossible de jouer le test sonore.');
          else showAlert('info', 'Bip matériel joué sur le CoreS3.');
        } catch (err) {
          showAlert('error', err.message);
        }
      },
      stopImmediate: () => handleStopImmediate(),
      resetMicDefaults: () => {
        state.draftConfig.mic = { ...RECOMMENDED_MIC_CONFIG };
        markOfflineDraftIfDisconnected();
        showAlert('info', 'Valeurs microphone recommandées chargées. Tes modifications sont prêtes à être essayées.');
        renderAll();
      },
      resetSilenceFiltering: () => {
        state.draftConfig.mic = applyNormalSilenceFiltering(state.draftConfig.mic);
        markOfflineDraftIfDisconnected();
        showAlert('info', 'Filtrage du silence réglé sur normal. Tes modifications sont prêtes à être essayées.');
        renderAll();
      },
      restoreConfig: () => handleRestoreConfig(),
      loadProfileByIndex,
      toggleConnect: () => handleConnectToggle(),
      refreshFromDevice: async () => {
        try {
          await syncFromDevice();
          showAlert('success', 'Informations actualisées depuis le CoreS3.');
        } catch (err) {
          showAlert('error', err.message);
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
          showAlert('error', err.message);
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
      importProfile: () => {
        document.getElementById('hidden-import-input')?.click();
      },
      exportCurrentProfile: () => {
        const json = state.profilesManager.exportProfileJson(state.draftConfig);
        downloadTextFile(`${state.draftConfig.profileName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`, json);
      },
    },
  });

  applyUiModeDom();
  bindEvents();
  await state.profilesManager.loadBuiltInProfiles();
  if (!serial.isSupported()) {
    showAlert(
      'warning',
      'Web Serial API non détectée. Ouvre http://127.0.0.1:3000 dans Google Chrome ou Microsoft Edge sur PC.',
      0
    );
  }
  renderAll();
}

init();
