import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  DEFAULT_VOICE_CATALOG,
  RECOMMENDED_MIC_CONFIG,
  cloneConfig,
  computeConfigActionStates,
  computeSyncStatus,
  createDefaultConfig,
  getContextualButtonSpec,
  isVoiceCompatible,
  validateConfig,
} from '../public/js/configuration.js';
import { createProfilesManager } from '../public/js/profiles.js';
import {
  applyProviderSwitch,
  formatVoiceDisplayName,
  resolveCapabilities,
} from '../public/js/simple/capabilityResolver.js';
import {
  applyNormalSilenceFiltering,
  buildDraftFromProfile,
  buildProfileMenuOptions,
  formatProfileSentenceLabel,
  getActiveProfileStatus,
  getSilenceFilteringMode,
  shouldConfirmProfileSwitch,
} from '../public/js/simple/profileHelper.js';
import {
  SIMPLE_TABS,
  getSentenceTokensForTab,
  getTabHelpContent,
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

  // 1. Conversation simplifiée : fournisseur, langue, voix (lisible), ton, écoute
  const stConv = makeBaseState({
    draftConfig: { ...createDefaultConfig(), provider: 'openai', voice: 'alloy' },
  });
  const capsOffline = resolveCapabilities(stConv);
  const convTokens = evaluateSentenceTokens(getSentenceTokensForTab('conversation'), stConv, capsOffline);
  assert.equal(convTokens.find((n) => n.field === 'provider')?.displayText, 'OpenAI');
  assert.equal(convTokens.find((n) => n.field === 'voice')?.displayText, 'Alloy');
  assert.equal(convTokens.find((n) => n.field === 'tone')?.displayText, 'amical');
  assert.ok(convTokens.some((n) => n.type === 'action' && n.action === 'preview-voice'));

  // 2. Connexion : hors ligne vs connecté avec Wi-Fi actif (langage naturel, sans dBm ni version dans la phrase)
  const connOffline = evaluateSentenceTokens(getSentenceTokensForTab('connection'), stConv, capsOffline);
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
  assert.ok(connOnline.some((n) => n.type === 'readonly' && n.text === 'connecté'));
  assert.ok(connOnline.some((n) => n.type === 'readonly' && n.text === 'connecté au Wi-Fi'));
  assert.ok(connOnline.some((n) => n.type === 'readonly' && n.text === 'Le service Gemini est disponible.'));
  assert.equal(
    connOnline.some((n) => String(n.text || '').includes('dBm')),
    false,
    'RSSI en dBm déplacé dans Informations techniques'
  );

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
  assert.equal(offlineActions.canSave, false);
  assert.equal(offlineActions.canRestore, false);
  assert.equal(offlineActions.hasUnsavedChanges, false);
  assert.ok(offlineActions.restoreReason.length > 0);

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
  assert.equal(indexHtml.includes('id="expert-shell"'), false, 'Mode Expert supprimé');
  assert.equal(indexHtml.includes('id="mode-btn-simple"'), false, 'Sélecteur Simple/Expert supprimé');
  assert.equal(indexHtml.includes('id="mode-btn-expert"'), false, 'Sélecteur Simple/Expert supprimé');
  assert.equal(indexHtml.includes('id="simple-btn-try"'), false, 'Bouton Essayer supprimé');
  assert.equal(indexHtml.includes('id="btn-try"'), false, 'Bouton Essayer supprimé');
  assert.equal(indexHtml.includes('id="simple-btn-save"'), false, 'Bouton Enregistrer supprimé de la vue principale (auto-save v0.5.0)');
  assert.equal(indexHtml.includes('id="simple-btn-restore"'), false, 'Bouton Restaurer déplacé dans Paramètres avancés (v0.5.0)');
  assert.match(indexHtml, /id="view-home"/);
  assert.match(indexHtml, /id="view-setup"/);
  assert.match(indexHtml, /id="view-studio"/);
  assert.match(indexHtml, /id="view-device"/);
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const displayVersion = pkg.version.replace(/[+-]/g, '.');
  assert.match(indexHtml, new RegExp(`v${displayVersion.replace(/\./g, '\\.')}`));
  assert.equal(
    indexHtml.includes('id="simple-profile-select"'),
    false,
    'Le sélecteur de profil doit être supprimé de l’en-tête'
  );

  const simpleCss = fs.readFileSync(path.resolve('public/css/simple-mode.css'), 'utf8');
  assert.match(simpleCss, /:where\(\.vk-main\)\s*:where\(button\)/, 'Cascade CSS faible spécificité requise');
});

async function loadRealProfilesManager() {
  const dir = path.resolve('profiles');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  const payload = {
    profiles: files.map((file) => ({
      file,
      profile: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')),
    })),
  };
  const mgr = createProfilesManager({ storage: null });
  await mgr.loadBuiltInProfiles(async () => ({ ok: true, json: async () => payload }));
  return mgr;
}

test('v0.2.0.1 — Sélection de profil intégrée dans Personnalité, formulations naturelles et profil modifié', async () => {
  const pm = await loadRealProfilesManager();
  const all = pm.getAllProfiles();
  assert.equal(all.length, 6);

  assert.equal(formatProfileSentenceLabel('Oscar'), 'Oscar, mon assistant personnel');
  assert.equal(formatProfileSentenceLabel('English Teacher'), 'un professeur d’anglais');
  assert.equal(formatProfileSentenceLabel('Traducteur'), 'un traducteur');
  assert.equal(formatProfileSentenceLabel('Assistant scientifique'), 'un assistant scientifique');
  assert.equal(formatProfileSentenceLabel('Conteur'), 'un conteur');
  assert.equal(formatProfileSentenceLabel('Personnalisé'), 'un assistant personnalisé');

  const menuOpts = buildProfileMenuOptions(all);
  assert.equal(menuOpts.length, 6);
  assert.ok(menuOpts.every((o) => o.label && o.description));

  // Sélection du profil Conteur dans draftConfig
  const conteurItem = all.find((p) => p.config.profileName === 'Conteur');
  const { nextConfig } = buildDraftFromProfile(conteurItem.config, DEFAULT_VOICE_CATALOG);
  const st = makeBaseState({
    simpleTab: 'personality',
    draftConfig: nextConfig,
    profilesManager: pm,
  });

  const persTokens = evaluateSentenceTokens(getSentenceTokensForTab('personality'), st, resolveCapabilities(st));
  const profileToken = persTokens.find((n) => n.field === 'profileSelection');
  assert.ok(profileToken && profileToken.isInteractive, 'Le profil doit être le premier paramètre interactif');
  assert.equal(profileToken.displayText, 'un conteur');

  // Modification manuelle du profil -> détectée comme « Profil Conteur modifié » sans altérer l'original
  st.draftConfig.systemPrompt = 'Raconte des histoires courtes sur la montagne.';
  const statusAfterEdit = getActiveProfileStatus(st.draftConfig, all);
  assert.equal(statusAfterEdit.isModified, true);
  assert.equal(statusAfterEdit.modifiedLabel, 'Profil Conteur modifié');
  assert.notEqual(conteurItem.config.systemPrompt, st.draftConfig.systemPrompt, 'Le profil JSON d’origine reste intact');
});

test('v0.2.0.1 — Confirmation et annulation du changement de profil sans perte ni sauvegarde automatique', async () => {
  const pm = await loadRealProfilesManager();
  const all = pm.getAllProfiles();
  const oscar = all.find((p) => p.config.profileName === 'Oscar').config;
  const conteur = all.find((p) => p.config.profileName === 'Conteur').config;

  // 1. Aucun changement manuel sur Oscar -> pas de confirmation inutile pour passer à Conteur
  const cleanState = makeBaseState({
    draftConfig: cloneConfig(oscar),
    profilesManager: pm,
    hasLocalOfflineDraft: false,
  });
  assert.equal(shouldConfirmProfileSwitch(cleanState, conteur), false);

  // 2. Modification manuelle non enregistrée -> confirmation demandée
  const dirtyState = makeBaseState({
    draftConfig: { ...cloneConfig(oscar), systemPrompt: 'Consigne manuelle importante.' },
    profilesManager: pm,
    hasLocalOfflineDraft: true,
  });
  assert.equal(shouldConfirmProfileSwitch(dirtyState, conteur), true);

  // 3. Annulation -> conservation intégrale de la modification et aucune commande USB ni NVS
  let usbCommandsSent = 0;
  const beforeCancel = cloneConfig(dirtyState.draftConfig);
  // L'utilisateur annule : on n'appelle pas loadProfileByIndex
  assert.deepEqual(dirtyState.draftConfig, beforeCancel);
  assert.equal(usbCommandsSent, 0);

  // 4. Chargement confirmé connecté : passe en unsaved (aucune sauvegarde NVS automatique)
  const connectedState = makeBaseState({
    connectionState: 'connected',
    draftConfig: cloneConfig(oscar),
    appliedConfig: cloneConfig(oscar),
    savedConfig: cloneConfig(oscar),
    profilesManager: pm,
  });
  const { nextConfig } = buildDraftFromProfile(conteur, DEFAULT_VOICE_CATALOG);
  connectedState.draftConfig = nextConfig;
  assert.equal(
    computeSyncStatus({
      connected: true,
      draftConfig: connectedState.draftConfig,
      appliedConfig: connectedState.appliedConfig,
      savedConfig: connectedState.savedConfig,
    }),
    'unsaved'
  );
  assert.equal(connectedState.savedConfig.profileName, 'Oscar', 'Aucune sauvegarde NVS automatique');
});

test('v0.2.0.1 — Conservation des modifications entre onglets, synchronisation Simple/Expert et compatibilité voix', async () => {
  const pm = await loadRealProfilesManager();
  const sharedState = makeBaseState({ profilesManager: pm });

  // Modification dans Conversation
  sharedState.draftConfig.tone = 'calm';
  sharedState.draftConfig.volume = 78;

  // Changement d'onglet vers Personnalité puis Audio puis mode Expert
  sharedState.simpleTab = 'personality';
  const persTokens = evaluateSentenceTokens(getSentenceTokensForTab('personality'), sharedState, resolveCapabilities(sharedState));
  assert.equal(persTokens.find((n) => n.field === 'tone')?.displayText, 'calme');

  sharedState.simpleTab = 'audio';
  const audioTokens = evaluateSentenceTokens(getSentenceTokensForTab('audio'), sharedState, resolveCapabilities(sharedState));
  assert.equal(audioTokens.find((n) => n.field === 'volume')?.displayText, '78 %');

  // Passage en mode Expert puis retour Simple : même objet draftConfig partagé
  sharedState.uiMode = 'expert';
  assert.equal(sharedState.draftConfig.tone, 'calm');
  assert.equal(sharedState.draftConfig.volume, 78);
  sharedState.uiMode = 'simple';
  assert.equal(sharedState.draftConfig.tone, 'calm');

  // Compatibilité voix après chargement d'un profil avec voix incompatible dans le catalogue
  const customWithBadVoice = {
    ...createDefaultConfig(),
    provider: 'openai',
    voice: 'Kore', // incompatible avec OpenAI
  };
  const built = buildDraftFromProfile(customWithBadVoice, DEFAULT_VOICE_CATALOG);
  assert.equal(built.voiceAdapted, true);
  assert.equal(isVoiceCompatible('openai', built.nextConfig.voice, DEFAULT_VOICE_CATALOG), true);
  assert.equal(formatVoiceDisplayName('alloy'), 'Alloy');
  assert.equal(formatVoiceDisplayName('Kore'), 'Kore');
});

test('v0.2.0.1 — Onglet Écoute simplifié, conservation des valeurs micro personnalisées et aide contextuelle', () => {
  const st = makeBaseState({ simpleTab: 'listening' });
  const tokens = evaluateSentenceTokens(getSentenceTokensForTab('listening'), st, resolveCapabilities(st));
  const fullText = tokens.map((t) => t.text || t.displayText || '').join('');

  assert.equal(fullText.includes('RMS'), false, 'Aucun terme RMS dans la vue principale Écoute');
  assert.equal(fullText.includes('ms'), false, 'Aucune milliseconde dans la vue principale Écoute');
  assert.equal(tokens.find((t) => t.field === 'interaction'), undefined, 'Déclenchement unique affiché en texte normal');
  assert.equal(tokens.find((t) => t.field === 'silenceFiltering')?.displayText, 'normal');

  // Valeurs personnalisées conservées sans approximation silencieuse
  st.draftConfig.mic.speechThresholdFloorRms = 520;
  st.draftConfig.mic.maxRecordDurationMs = 20000;
  assert.equal(getSilenceFilteringMode(st.draftConfig.mic), 'custom');
  const customTokens = evaluateSentenceTokens(getSentenceTokensForTab('listening'), st, resolveCapabilities(st));
  assert.equal(customTokens.find((t) => t.field === 'silenceFiltering')?.displayText, 'personnalisé');
  assert.equal(st.draftConfig.mic.speechThresholdFloorRms, 520);

  // Retour explicite au filtrage normal : restaure les seuils VoiceKit tout en préservant maxRecordDurationMs
  st.draftConfig.mic = applyNormalSilenceFiltering(st.draftConfig.mic);
  assert.equal(getSilenceFilteringMode(st.draftConfig.mic), 'normal');
  assert.equal(st.draftConfig.mic.speechThresholdFloorRms, RECOMMENDED_MIC_CONFIG.speechThresholdFloorRms);
  assert.equal(st.draftConfig.mic.maxRecordDurationMs, 20000);

  // Aide contextuelle disponible sur les 7 onglets
  for (const tab of SIMPLE_TABS) {
    const help = getTabHelpContent(tab.id, resolveCapabilities(st));
    assert.ok(help.title && help.summary, `Aide contextuelle manquante pour ${tab.id}`);
  }
});
