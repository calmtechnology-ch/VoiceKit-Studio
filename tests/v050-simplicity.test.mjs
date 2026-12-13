import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_VOICE_CATALOG,
  cloneConfig,
  createDefaultConfig,
  getContextualButtonSpec,
  isVoiceCompatible,
} from '../public/js/configuration.js';
import { createConfigSyncController } from '../public/js/configSyncController.js';
import {
  getFriendlyAutoSaveStatus,
  getFriendlyConnectionError,
  getFriendlyProviderError,
  getFriendlyVoiceStateLabel,
  getFriendlyWifiError,
} from '../public/js/errors/userMessages.js';
import { applyProviderSwitch } from '../public/js/simple/capabilityResolver.js';
import { evaluateConnectionSyncDecision } from '../public/js/sync/configMerge.js';
import { getStudioSentenceTokens } from '../public/js/views/studioView.js';
import {
  APP_VIEWS,
  DETECTION_CASES,
  classifyConnectionError,
  evaluateSetupProgress,
  resolveAppView,
  resolveDefaultSetupProvider,
} from '../public/js/views/viewRouter.js';

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 1. Détermination de la vue à afficher (Accueil / Configuration / Studio)
test('v0.5.0 — Détermination automatique de la vue selon l’état réel du CoreS3', () => {
  // Déconnecté -> Accueil
  const rHome = resolveAppView({ connectionState: 'disconnected' });
  assert.equal(rHome.view, APP_VIEWS.HOME);
  assert.equal(rHome.detectionCase, DETECTION_CASES.DISCONNECTED);

  // Connecté + configuration incomplète (Wi-Fi absent) -> Configuration (CAS C)
  const rSetup = resolveAppView({
    connectionState: 'connected',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
    capabilities: { supportsProvisioning: true },
    setupStatus: { wifiConfigured: false, wifiConnected: false, geminiKeyAvailable: false, openaiKeyAvailable: false },
    deviceStatus: { state: 'OFFLINE', wifiConnected: false },
  });
  assert.equal(rSetup.view, APP_VIEWS.CONFIG);
  assert.equal(rSetup.detectionCase, DETECTION_CASES.CASE_C_INCOMPLETE_CONFIG);
  assert.equal(rSetup.setupProgress.activeStep, 'wifi');

  // Connecté + configuration complète -> Studio direct (CAS D)
  const rStudio = resolveAppView({
    connectionState: 'connected',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
    capabilities: { supportsProvisioning: true },
    setupStatus: { wifiConfigured: true, wifiConnected: true, wifiSsid: 'Maison', geminiKeyAvailable: true, openaiKeyAvailable: false },
    deviceStatus: { state: 'READY', wifiConnected: true },
  });
  assert.equal(rStudio.view, APP_VIEWS.STUDIO);
  assert.equal(rStudio.detectionCase, DETECTION_CASES.CASE_D_READY);
});

// 2. Reprise d'une configuration partielle + problème réseau temporaire ≠ configuration absente
test('v0.5.0 — Reprise de configuration partielle et distinction problème réseau temporaire (CAS E)', () => {
  // Wi-Fi déjà configuré, clé IA manquante -> reprend directement sur l'étape IA
  const partialAi = evaluateSetupProgress({
    capabilities: { supportsProvisioning: true },
    setupStatus: { wifiConfigured: true, wifiConnected: true, wifiSsid: 'Bureau', geminiKeyAvailable: false, openaiKeyAvailable: false },
    deviceStatus: { wifiConnected: true },
  });
  assert.equal(partialAi.isConfigComplete, false);
  assert.equal(partialAi.activeStep, 'ai');

  // Wi-Fi configuré + clé IA configurée, mais Wi-Fi momentanément coupé -> Studio + CAS E (pas Configuration!)
  const tempNet = resolveAppView({
    connectionState: 'connected',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
    capabilities: { supportsProvisioning: true },
    setupStatus: { wifiConfigured: true, wifiConnected: false, wifiSsid: 'Maison', geminiKeyAvailable: true, openaiKeyAvailable: false },
    deviceStatus: { state: 'OFFLINE', wifiConnected: false, wifiConfigured: true },
  });
  assert.equal(tempNet.view, APP_VIEWS.STUDIO);
  assert.equal(tempNet.detectionCase, DETECTION_CASES.CASE_E_CONNECTION_ISSUE);
  assert.equal(tempNet.issue.code, 'WIFI_TEMPORARILY_DISCONNECTED');

  // Présélection Gemini uniquement si aucun fournisseur n'est déjà configuré
  assert.equal(resolveDefaultSetupProvider({ setupProgress: { configuredProvider: null } }), 'gemini');
  assert.equal(resolveDefaultSetupProvider({ setupProgress: { configuredProvider: 'openai' } }), 'openai');
});

// 3. Gestion d'un appareil non reconnu (CAS A / CAS B / Port occupé / Annulation)
test('v0.5.0 — Gestion appareil non reconnu : silence série ne lance jamais un flashage auto', () => {
  const noResp = classifyConnectionError({ code: 'NO_RESPONSE', message: 'Aucune réponse du CoreS3.' });
  assert.equal(noResp.caseId, DETECTION_CASES.CASE_A_NO_VOICEKIT);
  assert.equal(noResp.canRetry, true);
  assert.equal(noResp.suggestInstall, true);

  const friendlyNoResp = getFriendlyConnectionError('NO_RESPONSE');
  assert.match(friendlyNoResp.title, /ne répond pas/i);
  assert.equal(friendlyNoResp.actionLabel, 'Réessayer');
  assert.equal(friendlyNoResp.secondaryLabel, 'Installer VoiceKit');

  const incompat = classifyConnectionError({ code: 'INCOMPATIBLE_FIRMWARE', message: 'Firmware incompatible' });
  assert.equal(incompat.caseId, DETECTION_CASES.CASE_B_INCOMPATIBLE_FIRMWARE);
  assert.equal(incompat.suggestUpdate, true);

  const busy = classifyConnectionError({ name: 'NetworkError', message: 'Failed to open serial port' });
  assert.equal(busy.code, 'PORT_BUSY');
  assert.equal(busy.suggestInstall, false);

  const cancelled = classifyConnectionError({ name: 'NotFoundError', message: 'No port selected' });
  assert.equal(cancelled.code, 'USER_CANCELLED');
  assert.equal(cancelled.suggestInstall, false);
});

// 4. Sauvegarde automatique temporisée + regroupement + confirmation réelle
test('v0.5.0 — Sauvegarde automatique temporisée avec regroupement et confirmation réelle CoreS3', async () => {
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

  let applyCount = 0;
  let saveCount = 0;
  const phases = [];

  const fakeSerial = {
    isConnected: () => true,
    async applyConfig(patch) {
      applyCount += 1;
      const active = { ...cloneConfig(state.appliedConfig), ...patch };
      return { ok: true, data: { accepted: true, async: false, active } };
    },
    async saveConfig(cfg) {
      saveCount += 1;
      return { ok: true, data: { persisted: true, saved: cloneConfig(cfg) } };
    },
  };

  const sync = createConfigSyncController({
    serial: fakeSerial,
    getState: () => state,
    defaultDebounceMs: 25,
    autoSaveEnabled: true,
    autoSaveDelayMs: 60,
    onSyncStateChange: (s) => phases.push(s.autoSavePhase),
    onAppliedConfig: (active) => {
      state.appliedConfig = active;
    },
    onSavedConfig: (saved) => {
      state.savedConfig = saved;
    },
  });

  // Modifications rapprochées : doivent être regroupées en 1 seul apply et 1 seul save_config
  state.draftConfig.volume = 50;
  sync.scheduleApply();
  await delay(10);
  state.draftConfig.volume = 72;
  sync.scheduleApply();

  await delay(130);
  assert.equal(applyCount, 1);
  assert.equal(saveCount, 1);
  assert.equal(state.savedConfig.volume, 72);
  assert.equal(sync.getSyncState().autoSavePhase, 'saved');
  assert.ok(phases.includes('modifying'));
  assert.ok(phases.includes('saving'));
  assert.ok(phases.includes('saved'));
});

// 5. Absence d'écritures flash inutiles si aucune valeur n'a réellement changé
test('v0.5.0 — Aucune écriture flash inutile lorsque la valeur revient à la sauvegarde', async () => {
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

  let saveCalls = 0;
  const fakeSerial = {
    isConnected: () => true,
    async applyConfig(patch) {
      return { ok: true, data: { accepted: true, async: false, active: { ...state.appliedConfig, ...patch } } };
    },
    async saveConfig(cfg) {
      saveCalls += 1;
      return { ok: true, data: { persisted: true, saved: cloneConfig(cfg) } };
    },
  };

  const sync = createConfigSyncController({
    serial: fakeSerial,
    getState: () => state,
    defaultDebounceMs: 15,
    autoSaveEnabled: true,
    autoSaveDelayMs: 60,
    onAppliedConfig: (active) => {
      state.appliedConfig = active;
    },
  });

  // Modification 65 -> 80 puis retour à 65 avant l'expiration du délai de sauvegarde
  state.draftConfig.volume = 80;
  sync.scheduleApply();
  await delay(30);
  state.draftConfig.volume = 65;
  sync.scheduleApply();
  await delay(100);

  assert.equal(saveCalls, 0, 'Aucune écriture NVS ne doit avoir lieu si la valeur finale est identique à savedConfig');
});

// 6. Échec de sauvegarde : ne jamais confirmer saved, proposer Réessayer
test('v0.5.0 — Échec de sauvegarde : jamais de fausse confirmation et reprise via Réessayer', async () => {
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

  let shouldFailSave = true;
  const fakeSerial = {
    isConnected: () => true,
    async applyConfig(patch) {
      return { ok: true, data: { accepted: true, async: false, active: { ...state.appliedConfig, ...patch } } };
    },
    async saveConfig(cfg) {
      if (shouldFailSave) {
        return { ok: false, message: 'Écriture NVS refusée.' };
      }
      return { ok: true, data: { persisted: true, saved: cloneConfig(cfg) } };
    },
  };

  const sync = createConfigSyncController({
    serial: fakeSerial,
    getState: () => state,
    defaultDebounceMs: 10,
    autoSaveEnabled: true,
    autoSaveDelayMs: 30,
    onAppliedConfig: (active) => {
      state.appliedConfig = active;
    },
    onSavedConfig: (saved) => {
      state.savedConfig = saved;
    },
  });

  state.draftConfig.volume = 78;
  sync.scheduleApply();
  await delay(90);

  assert.equal(sync.getSyncState().autoSavePhase, 'error');
  assert.equal(sync.getSyncState().canRetry, true);
  assert.equal(state.savedConfig.volume, 65, 'savedConfig ne doit pas être mis à jour sans confirmation');

  const friendlyErr = getFriendlyAutoSaveStatus({ phase: 'error' });
  assert.equal(friendlyErr.canRetry, true);

  // Réessayer après rétablissement
  shouldFailSave = false;
  await sync.retry();
  assert.equal(sync.getSyncState().autoSavePhase, 'saved');
  assert.equal(state.savedConfig.volume, 78);
});

// 7. Déconnexion pendant une modification et reconnexion
test('v0.5.0 — Déconnexion pendant une modification informe et préserve le brouillon sans secret', async () => {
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

  const sync = createConfigSyncController({
    serial: { isConnected: () => state.connectionState === 'connected' },
    getState: () => state,
    defaultDebounceMs: 80,
    autoSaveEnabled: true,
    autoSaveDelayMs: 200,
  });

  state.draftConfig.assistantName = 'Nova';
  sync.scheduleApply();
  assert.equal(sync.getSyncState().autoSavePhase, 'modifying');

  // Déconnexion avant la fin de la sauvegarde
  state.connectionState = 'disconnected';
  sync.resetOnDisconnect();
  assert.equal(sync.getSyncState().autoSavePhase, 'disconnected_unsaved');
  assert.equal(state.draftConfig.assistantName, 'Nova', 'Modification locale préservée');

  // À la reconnexion : si l'utilisateur n'a pas fait d'autre modif, le CoreS3 reste source de vérité sans modif locale,
  // et avec modif locale non sauvegardée, la décision détecte le conflit réel
  const decision = evaluateConnectionSyncDecision({
    draftConfig: state.draftConfig,
    initialConfig: base,
    lastSyncedConfig: base,
    remoteActiveConfig: base,
    userModifiedFields: new Set(['assistantName']),
    setupRequired: false,
  });
  assert.equal(decision.action, 'prompt_conflict');
});

// 8. Compatibilité fournisseur et voix + phrases Studio
test('v0.5.0 — Compatibilité fournisseur/voix et couverture des phrases interactives du Studio', () => {
  const cfg = createDefaultConfig();
  assert.equal(cfg.provider, 'gemini');
  assert.equal(isVoiceCompatible('gemini', cfg.voice, DEFAULT_VOICE_CATALOG), true);

  const switched = applyProviderSwitch(cfg, 'openai', DEFAULT_VOICE_CATALOG);
  assert.equal(switched.ok, true);
  assert.equal(switched.nextConfig.provider, 'openai');
  assert.equal(isVoiceCompatible('openai', switched.nextConfig.voice, DEFAULT_VOICE_CATALOG), true);
  assert.equal(switched.nextConfig.assistantName, cfg.assistantName);
  assert.equal(switched.nextConfig.volume, cfg.volume);

  const tokens = getStudioSentenceTokens();
  const fields = tokens.filter((t) => t.field).map((t) => t.field);
  for (const expected of ['assistantName', 'provider', 'language', 'voice', 'volume', 'tone', 'responseLength', 'systemPrompt']) {
    assert.ok(fields.includes(expected), `Le Studio doit exposer le mot interactif ${expected}`);
  }
  assert.ok(tokens.some((t) => t.action === 'preview-voice'), 'La prévisualisation vocale doit être préservée');
});

// 9. Protection des identifiants, messages d'erreur et absence de boutons redondants
test('v0.5.0 — Protection des identifiants, erreurs compréhensibles et absence de boutons redondants', () => {
  const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  assert.equal(html.includes('setup-wizard-dialog'), false, 'Ancien assistant modal 5 étapes supprimé');
  assert.equal(html.includes('simple-btn-save'), false, 'Bouton Enregistrer supprimé de la vue principale');
  assert.equal(html.includes('simple-btn-restore'), false, 'Bouton Restaurer déplacé dans Paramètres avancés');
  assert.equal(html.includes('simple-tabs'), false, 'Navigation 7 onglets supprimée de la vue principale');
  assert.match(html, /id="view-home"/);
  assert.match(html, /id="view-setup"/);
  assert.match(html, /id="view-studio"/);
  assert.match(html, /id="view-device"/);
  assert.match(html, /id="header-nav"/);
  assert.equal(html.includes('advanced-settings-dialog'), false, 'Ancienne fenêtre modale Paramètres avancés supprimée en v0.5.1');

  // Vérification sécurité de tous les nouveaux modules v0.5.0
  for (const rel of [
    'public/js/views/viewRouter.js',
    'public/js/views/homeView.js',
    'public/js/views/setupView.js',
    'public/js/views/studioView.js',
    'public/js/views/deviceView.js',
    'public/js/errors/userMessages.js',
  ]) {
    const src = fs.readFileSync(path.resolve(rel), 'utf8');
    assert.equal(src.includes('innerHTML'), false, `${rel}: aucun innerHTML autorisé`);
    assert.equal(src.includes('localStorage.setItem'), false, `${rel}: aucun stockage secret navigateur`);
    assert.equal(src.includes('speechSynthesis'), false, `${rel}: aucune simulation vocale`);
  }

  // Messages d'erreur utilisateur distincts et sans fuite de secrets
  const wifiAuth = getFriendlyWifiError('WIFI_AUTH_FAILED');
  assert.match(wifiAuth.message, /mot de passe/i);
  assert.equal(wifiAuth.actionLabel, 'Modifier le mot de passe');

  const usbAuth = getFriendlyWifiError('AUTH_REQUIRED');
  assert.equal(usbAuth.message, 'Touchez Configuration USB sur votre CoreS3.');

  const gemAuth = getFriendlyProviderError('gemini', 'AUTH_REJECTED');
  assert.equal(gemAuth.category, 'auth');
  assert.match(gemAuth.message, /clé Gemini/i);

  const oaiQuota = getFriendlyProviderError('openai', 'QUOTA_EXCEEDED');
  assert.equal(oaiQuota.category, 'quota');

  const unavail = getFriendlyProviderError('gemini', 'SERVICE_DOWN', 'secret sk-1234567890abcdef12345678');
  assert.equal(unavail.category, 'unavailable');
  assert.equal(unavail.detail.includes('sk-1234567890abcdef12345678'), false, 'Aucun secret dans les erreurs');
});

// 10. Non-régression des commandes vocales (PARLER / TERMINER / ANNULER / STOP)
test('v0.5.0 — Non-régression des commandes vocales et retours utilisateur clairs', () => {
  const ready = getContextualButtonSpec({ connected: true, deviceStatus: { state: 'READY' } });
  assert.equal(ready.label, 'PARLER');
  assert.equal(ready.action, 'start_capture');
  assert.equal(getFriendlyVoiceStateLabel({ state: 'READY' }), 'Prêt');

  const listening = getContextualButtonSpec({ connected: true, deviceStatus: { state: 'LISTENING' } });
  assert.equal(listening.label, 'TERMINER');
  assert.equal(listening.action, 'finish_capture');
  assert.equal(getFriendlyVoiceStateLabel({ state: 'LISTENING' }), 'Je vous écoute…');

  const processing = getContextualButtonSpec({ connected: true, deviceStatus: { state: 'PROCESSING' } });
  assert.equal(processing.label, 'ANNULER');
  assert.equal(processing.action, 'stop');
  assert.equal(getFriendlyVoiceStateLabel({ state: 'PROCESSING' }), 'Je réfléchis…');

  const speaking = getContextualButtonSpec({ connected: true, deviceStatus: { state: 'SPEAKING', audioPlaying: true } });
  assert.equal(speaking.label, 'STOP');
  assert.equal(speaking.action, 'stop');
  assert.equal(getFriendlyVoiceStateLabel({ state: 'SPEAKING', audioPlaying: true }), 'Réponse en cours…');
});
