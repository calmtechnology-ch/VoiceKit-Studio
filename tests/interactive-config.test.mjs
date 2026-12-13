import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_VOICE_CATALOG,
  cloneConfig,
  computeConfigActionStates,
  createDefaultConfig,
  getContextualButtonSpec,
  isVoiceCompatible,
  validateConfig,
} from '../public/js/configuration.js';
import {
  applyProviderSwitch,
  resolveCapabilities,
} from '../public/js/simple/capabilityResolver.js';
import {
  SIMPLE_TABS,
  getSentenceTokensForTab,
} from '../public/js/simple/sentenceDefinitions.js';
import { evaluateSentenceTokens } from '../public/js/simple/sentenceRenderer.js';
import { mapRealHardwareState } from '../public/js/simple/livePanel.js';

function makeBaseState(overrides = {}) {
  return {
    uiMode: 'simple',
    simpleTab: 'conversation',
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
    testPhrase: 'Bonjour Philippe !',
    ...overrides,
  };
}

test('v0.2.0 — Rendu des phrases sur les 7 onglets et valeurs conditionnelles', () => {
  assert.equal(SIMPLE_TABS.length, 7);
  assert.deepEqual(
    SIMPLE_TABS.map((t) => t.label),
    ['Conversation', 'Personnalité', 'Écoute', 'Audio', 'Actions', 'Connexion', 'Avancé']
  );

  // 1. Conversation sans accent puis avec accent
  const stNoAccent = makeBaseState();
  const capsOffline = resolveCapabilities(stNoAccent);
  const convNoAccent = evaluateSentenceTokens(getSentenceTokensForTab('conversation'), stNoAccent, capsOffline);
  const accentFieldEmpty = convNoAccent.find((n) => n.field === 'accent');
  assert.equal(accentFieldEmpty.displayText, 'sans accent particulier');

  const stWithAccent = makeBaseState({
    draftConfig: { ...createDefaultConfig(), accent: 'suisse romand' },
  });
  const convWithAccent = evaluateSentenceTokens(getSentenceTokensForTab('conversation'), stWithAccent, capsOffline);
  const accentFieldFilled = convWithAccent.find((n) => n.field === 'accent');
  assert.equal(accentFieldFilled.displayText, 'suisse romand');

  // 2. Connexion : hors ligne vs connecté avec Wi-Fi actif
  const connOffline = evaluateSentenceTokens(getSentenceTokensForTab('connection'), stNoAccent, capsOffline);
  assert.ok(connOffline.some((n) => n.type === 'readonly' && n.text === 'déconnecté'));
  assert.equal(connOffline.some((n) => n.isInteractive), false, 'Connexion ne contient aucun état fictif modifiable');

  const stOnline = makeBaseState({
    connectionState: 'connected',
    deviceInfo: { board: 'M5Stack-CoreS3', version: '0.1.0.2', voiceKitVersion: '0.6.7.2' },
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiConfigured: true,
      rssiDbm: -48,
      geminiKeyAvailable: true,
      openaiKeyAvailable: false,
      sessionState: 'READY',
    },
    capabilities: {
      providers: {
        gemini: { label: 'Google Gemini Live', model: 'gemini-2.5-flash', available: true },
        openai: { label: 'OpenAI Realtime', model: 'gpt-realtime-2.1-mini', available: false },
      },
      interactionModes: ['ptt'],
      supportsSpeakingRate: false,
      supportsHardwareMicGain: false,
      conversationPromptRequiresReboot: true,
    },
  });
  const capsOnline = resolveCapabilities(stOnline);
  const connOnline = evaluateSentenceTokens(getSentenceTokensForTab('connection'), stOnline, capsOnline);
  assert.ok(connOnline.some((n) => n.type === 'readonly' && n.text === '-48 dBm'));
  assert.ok(connOnline.some((n) => n.type === 'readonly' && n.text === 'v0.1.0.2'));
  assert.ok(connOnline.some((n) => n.type === 'readonly' && n.text === 'indisponible'));

  // 3. Actions : indisponible clairement identifié sans bouton d'exécution
  const actionsTokens = evaluateSentenceTokens(getSentenceTokensForTab('actions'), stOnline, capsOnline);
  assert.ok(actionsTokens.some((n) => n.type === 'unavailable'));
  assert.equal(actionsTokens.some((n) => n.type === 'action'), false);
});

test('v0.2.0 — Filtrage des capacités réelles et catalogues non vérifiés hors connexion', () => {
  // Hors connexion : catalogue local non vérifié
  const offlineCaps = resolveCapabilities(makeBaseState());
  assert.equal(offlineCaps.connected, false);
  assert.equal(offlineCaps.catalogVerified, false);
  assert.equal(offlineCaps.supportsSpeakingRate, false);
  assert.equal(offlineCaps.supportsHardwareMicGain, false);
  assert.equal(offlineCaps.supportsCustomActions, false);
  assert.ok(offlineCaps.providers.every((p) => p.available === true && p.verified === false));

  // Connecté avec clé Gemini seule : OpenAI indisponible
  const oneKeyCaps = resolveCapabilities(
    makeBaseState({
      connectionState: 'connected',
      deviceStatus: { geminiKeyAvailable: true, openaiKeyAvailable: false },
      capabilities: {
        providers: {
          gemini: { available: true },
          openai: { available: false },
        },
        interactionModes: ['ptt'],
      },
    })
  );
  assert.equal(oneKeyCaps.catalogVerified, true);
  assert.equal(oneKeyCaps.providers.find((p) => p.value === 'gemini').available, true);
  assert.equal(oneKeyCaps.providers.find((p) => p.value === 'openai').available, false);

  // Modes d'écoute non supportés explicitement marqués indisponibles
  const ptt = oneKeyCaps.startTriggerOptions.find((o) => o.value === 'ptt');
  const wake = oneKeyCaps.startTriggerOptions.find((o) => o.value === 'wake_word');
  const autoSilence = oneKeyCaps.endTriggerOptions.find((o) => o.value === 'auto_silence');
  assert.equal(ptt.available, true);
  assert.equal(wake.available, false);
  assert.equal(autoSilence.available, false);
});

test('v0.2.0 — Bascule fournisseur Gemini <-> OpenAI : adaptation de voix et préservation des autres réglages', () => {
  const initial = {
    ...createDefaultConfig(),
    provider: 'gemini',
    voice: 'Kore',
    language: 'fr-CH',
    tone: 'calm',
    style: 'expressive',
    volume: 74,
    systemPrompt: 'Consigne personnalisée à préserver.',
  };

  // Gemini -> OpenAI : Kore n'est pas compatible OpenAI -> bascule automatique vers voix OpenAI compatible
  const toOpenAi = applyProviderSwitch(initial, 'openai', DEFAULT_VOICE_CATALOG);
  assert.equal(toOpenAi.ok, true);
  assert.equal(toOpenAi.changed, true);
  assert.equal(toOpenAi.voiceAdapted, true);
  assert.equal(toOpenAi.nextConfig.provider, 'openai');
  assert.equal(isVoiceCompatible('openai', toOpenAi.nextConfig.voice, DEFAULT_VOICE_CATALOG), true);
  assert.equal(validateConfig(toOpenAi.nextConfig, DEFAULT_VOICE_CATALOG).valid, true);
  // Préservation stricte des autres champs
  assert.equal(toOpenAi.nextConfig.language, 'fr-CH');
  assert.equal(toOpenAi.nextConfig.tone, 'calm');
  assert.equal(toOpenAi.nextConfig.style, 'expressive');
  assert.equal(toOpenAi.nextConfig.volume, 74);
  assert.equal(toOpenAi.nextConfig.systemPrompt, 'Consigne personnalisée à préserver.');

  // OpenAI -> Gemini : retour propre avec voix Gemini compatible
  const backGemini = applyProviderSwitch(toOpenAi.nextConfig, 'GEMINI', DEFAULT_VOICE_CATALOG);
  assert.equal(backGemini.ok, true);
  assert.equal(backGemini.voiceAdapted, true);
  assert.equal(backGemini.nextConfig.provider, 'gemini');
  assert.equal(isVoiceCompatible('gemini', backGemini.nextConfig.voice, DEFAULT_VOICE_CATALOG), true);
  assert.equal(backGemini.nextConfig.systemPrompt, 'Consigne personnalisée à préserver.');

  // Fournisseur inconnu refusé proprement
  const invalid = applyProviderSwitch(initial, 'unknown_ai', DEFAULT_VOICE_CATALOG);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.nextConfig.provider, 'gemini');
});

test('v0.2.0 — États matériels réels du panneau live, hors connexion et priorité STOP', () => {
  // Hors connexion : bouton haut-parleur désactivé, boutons globaux désactivés, état Déconnecté
  const offlineState = makeBaseState();
  const offlineHw = mapRealHardwareState(offlineState);
  assert.equal(offlineHw.code, 'OFFLINE');
  assert.equal(offlineHw.label, 'Déconnecté');
  assert.equal(offlineHw.isLiveWave, false);

  const offlineConv = evaluateSentenceTokens(
    getSentenceTokensForTab('conversation'),
    offlineState,
    resolveCapabilities(offlineState)
  );
  const speakerBtn = offlineConv.find((n) => n.type === 'action' && n.action === 'preview-voice');
  assert.equal(speakerBtn.disabled, true);

  const offlineActions = computeConfigActionStates({
    connected: false,
    draftConfig: offlineState.draftConfig,
    appliedConfig: null,
    savedConfig: null,
  });
  assert.deepEqual(offlineActions, {
    canTry: false,
    canSave: false,
    canRestore: false,
    hasUnsavedChanges: false,
  });

  // Lecture vocale en cours -> onde animée réelle + STOP prioritaire
  const speakingState = makeBaseState({
    connectionState: 'connected',
    voicePreviewPhase: 'speaking',
    deviceStatus: { state: 'SPEAKING', audioPlaying: true },
  });
  const speakingHw = mapRealHardwareState(speakingState);
  assert.equal(speakingHw.code, 'SPEAKING');
  assert.equal(speakingHw.isLiveWave, true);
  assert.equal(
    getContextualButtonSpec({
      connected: true,
      deviceStatus: speakingState.deviceStatus,
      voicePreviewPhase: 'speaking',
    }).label,
    'STOP'
  );

  // Erreur matérielle -> signalée clairement
  const errHw = mapRealHardwareState(
    makeBaseState({
      connectionState: 'connected',
      deviceStatus: { state: 'ERROR', lastError: 'Session expirée' },
    })
  );
  assert.equal(errHw.code, 'ERROR');
  assert.equal(errHw.isError, true);
  assert.match(errHw.summary, /Session expirée/);
});

test('v0.2.0 — Sécurité, absence de simulation et partage strict Simple/Expert', () => {
  const simpleDir = path.resolve('public/js/simple');
  const files = fs.readdirSync(simpleDir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 6, 'Les 6 modules du moteur simple doivent exister');

  for (const file of files) {
    const src = fs.readFileSync(path.join(simpleDir, file), 'utf8');
    assert.equal(src.includes('speechSynthesis'), false, `${file}: aucune synthèse navigateur fictive`);
    assert.equal(src.includes('innerHTML'), false, `${file}: aucune injection innerHTML autorisée`);
    assert.equal(src.includes('GEMINI_API_KEY'), false, `${file}: aucun secret`);
    assert.equal(src.includes('WIFI_PASSWORD'), false, `${file}: aucun secret`);
  }

  const indexHtml = fs.readFileSync(path.resolve('public/index.html'), 'utf8');
  assert.match(indexHtml, /id="simple-shell"/);
  assert.match(indexHtml, /id="expert-shell"/);
  assert.match(indexHtml, /id="mode-btn-simple"/);
  assert.match(indexHtml, /id="mode-btn-expert"/);
  assert.match(indexHtml, /id="simple-btn-try"/);
  assert.match(indexHtml, /id="simple-btn-save"/);
  assert.match(indexHtml, /id="simple-btn-restore"/);
  assert.match(indexHtml, /id="simple-voice-btn"/);
  assert.match(indexHtml, /v0\.2\.0/);
});
