/**
 * Définition déclarative des 7 onglets du Mode Simple de VoiceKit-Studio v0.2.0.
 * Chaque paramètre est directement relié aux champs réels de StudioConfig et aux
 * capacités exposées par le firmware.
 */

import {
  STYLE_LABELS,
  TONE_LABELS,
  RESPONSE_LENGTH_LABELS,
  formatLanguageSentence,
  formatProviderName,
  formatResponseLengthLabel,
  formatStyleLabel,
  formatToneLabel,
} from './capabilityResolver.js';

export const SIMPLE_TABS = Object.freeze([
  { id: 'conversation', label: 'Conversation' },
  { id: 'personality', label: 'Personnalité' },
  { id: 'listening', label: 'Écoute' },
  { id: 'audio', label: 'Audio' },
  { id: 'actions', label: 'Actions' },
  { id: 'connection', label: 'Connexion' },
  { id: 'advanced', label: 'Avancé' },
]);

function truncateForSentence(text, maxLen = 78) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'aucune consigne personnalisée';
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatSecondsFromMs(ms) {
  const sec = Number(ms) / 1000;
  if (!Number.isFinite(sec)) return '—';
  const rounded = Math.round(sec * 10) / 10;
  return rounded === 1 ? '1 seconde' : `${String(rounded).replace('.', ',')} secondes`;
}

const STYLE_OPTIONS = Object.entries(STYLE_LABELS).map(([value, label]) => ({
  value,
  label,
  description: 'Préférence textuelle transmise à VoiceKit',
  available: true,
}));

const TONE_OPTIONS = Object.entries(TONE_LABELS).map(([value, label]) => ({
  value,
  label,
  description: 'Préférence textuelle transmise à VoiceKit',
  available: true,
}));

const LENGTH_OPTIONS = [
  { value: 'short', label: RESPONSE_LENGTH_LABELS.short, description: '1 à 3 phrases brèves', available: true },
  { value: 'medium', label: RESPONSE_LENGTH_LABELS.medium, description: 'Court paragraphe structuré', available: true },
  { value: 'detailed', label: RESPONSE_LENGTH_LABELS.detailed, description: 'Explications pédagogiques détaillées', available: true },
];

export function getSentenceTokensForTab(tabId) {
  switch (tabId) {
    case 'conversation':
      return [
        { type: 'text', value: 'Je veux discuter avec ' },
        {
          type: 'select',
          field: 'provider',
          label: 'Fournisseur IA',
          hint: 'Paramètre natif VoiceKit. Changer de fournisseur adapte la voix si nécessaire.',
          getValue: (state) => state.draftConfig.provider,
          getDisplay: (state) => formatProviderName(state.draftConfig.provider),
          getOptions: (_state, caps) => caps.providers,
        },
        { type: 'text', value: ' en ' },
        {
          type: 'select',
          field: 'language',
          label: 'Langue',
          hint: 'Préférence linguistique transmise à VoiceKit.',
          getValue: (state) => state.draftConfig.language,
          getDisplay: (state) => formatLanguageSentence(state.draftConfig.language),
          getOptions: (_state, caps) => caps.languages,
        },
        { type: 'text', value: '.' },
        { type: 'break' },
        { type: 'text', value: 'Mon assistant utilise la voix ' },
        {
          type: 'voice',
          field: 'voice',
          label: 'Voix',
          hint: 'Catalogue réel du fournisseur actif.',
          getValue: (state) => state.draftConfig.voice,
          getDisplay: (state) => state.draftConfig.voice || '—',
          getOptions: (state, caps) => caps.getVoicesForProvider(state.draftConfig.provider),
        },
        {
          type: 'action',
          action: 'preview-voice',
          icon: 'speaker',
          label: 'Écouter la voix',
          isDisabled: (state) => state.connectionState !== 'connected' || state.voicePreviewPhase === 'preparing',
          isActive: (state) => state.voicePreviewPhase === 'speaking',
          getTitle: (state) =>
            state.connectionState !== 'connected'
              ? 'Connecte le CoreS3 pour écouter réellement cette voix'
              : state.voicePreviewPhase === 'speaking'
              ? 'Lecture en cours sur le CoreS3 (clique sur STOP pour arrêter)'
              : 'Écouter cette voix réellement sur le haut-parleur du CoreS3',
        },
        { type: 'text', value: ', sur un style ' },
        {
          type: 'select',
          field: 'style',
          label: 'Style vocal',
          hint: 'Préférence textuelle transmise dans les directives vocales VoiceKit.',
          getValue: (state) => state.draftConfig.style,
          getDisplay: (state) => formatStyleLabel(state.draftConfig.style),
          getOptions: () => STYLE_OPTIONS,
        },
        { type: 'text', value: ' et un ton ' },
        {
          type: 'select',
          field: 'tone',
          label: 'Ton',
          hint: 'Préférence textuelle transmise dans les directives vocales VoiceKit.',
          getValue: (state) => state.draftConfig.tone,
          getDisplay: (state) => formatToneLabel(state.draftConfig.tone),
          getOptions: () => TONE_OPTIONS,
        },
        {
          type: 'conditional',
          when: (state) => Boolean(state.draftConfig.accent && state.draftConfig.accent.trim()),
          tokens: [
            { type: 'text', value: ', avec un accent ' },
            {
              type: 'text-input',
              field: 'accent',
              label: 'Accent souhaité (optionnel)',
              hint: 'Préférence textuelle optionnelle (64 caractères max). Laisse vide pour aucun accent particulier.',
              maxLength: 64,
              allowEmpty: true,
              placeholder: 'Ex. suisse romand, britannique doux…',
              getValue: (state) => state.draftConfig.accent || '',
              getDisplay: (state) => state.draftConfig.accent.trim(),
            },
          ],
        },
        {
          type: 'conditional',
          when: (state) => !state.draftConfig.accent || !state.draftConfig.accent.trim(),
          tokens: [
            { type: 'text', value: ', ' },
            {
              type: 'text-input',
              field: 'accent',
              label: 'Accent souhaité (optionnel)',
              hint: 'Préférence textuelle optionnelle (64 caractères max).',
              maxLength: 64,
              allowEmpty: true,
              placeholder: 'Ex. suisse romand, britannique doux…',
              getValue: () => '',
              getDisplay: () => 'sans accent particulier',
            },
          ],
        },
        { type: 'text', value: '.' },
      ];

    case 'personality':
      return [
        { type: 'text', value: 'Je veux que ' },
        {
          type: 'text-input',
          field: 'assistantName',
          label: 'Nom de l’assistant',
          hint: 'Affiché sur l’écran du CoreS3 et utilisé dans l’identité de l’assistant (64 car. max).',
          maxLength: 64,
          required: true,
          getValue: (state) => state.draftConfig.assistantName,
          getDisplay: (state) => state.draftConfig.assistantName || 'Mon assistant',
        },
        { type: 'text', value: ' soit ' },
        {
          type: 'text-input',
          field: 'role',
          label: 'Rôle de l’assistant',
          hint: 'Décrit la spécialité de l’assistant (128 caractères max).',
          maxLength: 128,
          required: false,
          getValue: (state) => state.draftConfig.role,
          getDisplay: (state) => state.draftConfig.role || 'mon assistant personnel',
        },
        { type: 'text', value: '.' },
        { type: 'break' },
        { type: 'text', value: 'Il doit me répondre sur un ton ' },
        {
          type: 'select',
          field: 'tone',
          label: 'Ton',
          hint: 'Ne modifie pas tes instructions personnalisées ci-dessous.',
          getValue: (state) => state.draftConfig.tone,
          getDisplay: (state) => formatToneLabel(state.draftConfig.tone),
          getOptions: () => TONE_OPTIONS,
        },
        { type: 'text', value: ' avec des réponses ' },
        {
          type: 'select',
          field: 'responseLength',
          label: 'Longueur des réponses',
          hint: 'Guide la concision des réponses sans écraser tes consignes personnalisées.',
          getValue: (state) => state.draftConfig.responseLength,
          getDisplay: (state) => formatResponseLengthLabel(state.draftConfig.responseLength),
          getOptions: () => LENGTH_OPTIONS,
        },
        { type: 'text', value: '.' },
        { type: 'break' },
        { type: 'text', value: 'Sa consigne principale est : « ' },
        {
          type: 'textarea',
          field: 'systemPrompt',
          label: 'Consigne principale (instructions système)',
          hint: 'Respecte la limite du firmware. Enregistre puis redémarre le CoreS3 pour activer en conversation.',
          getMaxLength: (_state, caps) => caps.maxSystemPromptLength,
          getValue: (state) => state.draftConfig.systemPrompt || '',
          getDisplay: (state) => truncateForSentence(state.draftConfig.systemPrompt, 92),
        },
        { type: 'text', value: ' »' },
      ];

    case 'listening':
      return [
        { type: 'text', value: 'Le micro s’ouvre quand ' },
        {
          type: 'select',
          field: 'interaction',
          label: 'Déclenchement de l’écoute',
          hint: 'Seul le mode Push-to-Talk à deux clics est supporté par VoiceKit v0.6.7.2.',
          getValue: (state) => state.draftConfig.interaction || 'ptt',
          getDisplay: () => 'je touche l’écran',
          getOptions: (_state, caps) => caps.startTriggerOptions,
        },
        { type: 'text', value: ' et se ferme quand ' },
        {
          type: 'select',
          field: 'interactionEnd',
          label: 'Fin de la prise de parole',
          hint: 'Le deuxième appui termine la capture et lance la validation locale du silence.',
          getValue: () => 'second_tap',
          getDisplay: () => 'je touche à nouveau l’écran',
          getOptions: (_state, caps) => caps.endTriggerOptions,
        },
        { type: 'text', value: '.' },
        { type: 'break' },
        { type: 'text', value: 'La capture accepte une parole d’au moins ' },
        {
          type: 'range',
          field: 'mic.minSpeechDurationMs',
          label: 'Durée minimale de parole',
          hint: 'Durée minimale de parole détectée pour valider une capture (100 à 2000 ms).',
          min: 100,
          max: 2000,
          step: 25,
          formatValue: (v) => `${v} ms`,
          getValue: (state) => state.draftConfig.mic.minSpeechDurationMs,
          getDisplay: (state) => `${state.draftConfig.mic.minSpeechDurationMs} ms`,
        },
        { type: 'text', value: ' jusqu’à ' },
        {
          type: 'range',
          field: 'mic.maxRecordDurationMs',
          label: 'Durée maximale d’enregistrement',
          hint: 'Durée maximale d’une capture Push-to-Talk (3 à 30 secondes).',
          min: 3000,
          max: 30000,
          step: 500,
          formatValue: (v) => formatSecondsFromMs(v),
          getValue: (state) => state.draftConfig.mic.maxRecordDurationMs,
          getDisplay: (state) => formatSecondsFromMs(state.draftConfig.mic.maxRecordDurationMs),
        },
        { type: 'text', value: ', avec un seuil de rejet du silence à ' },
        {
          type: 'range',
          field: 'mic.speechThresholdFloorRms',
          label: 'Seuil de rejet du silence (RMS)',
          hint: 'Rejette localement les captures trop faibles sans les envoyer à l’IA (100 à 2500 RMS).',
          min: 100,
          max: 2500,
          step: 20,
          formatValue: (v) => `${v} RMS`,
          getValue: (state) => state.draftConfig.mic.speechThresholdFloorRms,
          getDisplay: (state) => `${state.draftConfig.mic.speechThresholdFloorRms} RMS`,
        },
        { type: 'text', value: '.' },
      ];

    case 'audio':
      return [
        { type: 'text', value: 'Mon assistant utilise la voix ' },
        {
          type: 'voice',
          field: 'voice',
          label: 'Voix',
          hint: 'Catalogue réel du fournisseur actif.',
          getValue: (state) => state.draftConfig.voice,
          getDisplay: (state) => state.draftConfig.voice || '—',
          getOptions: (state, caps) => caps.getVoicesForProvider(state.draftConfig.provider),
        },
        {
          type: 'action',
          action: 'preview-voice',
          icon: 'speaker',
          label: 'Écouter la voix',
          isDisabled: (state) => state.connectionState !== 'connected' || state.voicePreviewPhase === 'preparing',
          isActive: (state) => state.voicePreviewPhase === 'speaking',
          getTitle: (state) =>
            state.connectionState !== 'connected'
              ? 'Connecte le CoreS3 pour écouter réellement cette voix'
              : 'Écouter cette voix sur le haut-parleur du CoreS3',
        },
        { type: 'text', value: ' avec un volume de ' },
        {
          type: 'range',
          field: 'volume',
          label: 'Volume du haut-parleur',
          hint: 'Plage recommandée sur CoreS3 : 60 à 85 % pour éviter la saturation.',
          min: 0,
          max: 100,
          step: 1,
          formatValue: (v) => `${v} %`,
          getValue: (state) => state.draftConfig.volume,
          getDisplay: (state) => `${state.draftConfig.volume} %`,
        },
        { type: 'text', value: '.' },
        { type: 'break' },
        { type: 'text', value: 'Le haut-parleur est ' },
        {
          type: 'boolean',
          field: 'muted',
          label: 'État du haut-parleur',
          hint: 'Active ou coupe la sortie audio AW88298 du CoreS3.',
          getValue: (state) => Boolean(state.draftConfig.muted),
          getDisplay: (state) => (state.draftConfig.muted ? 'muet' : 'activé'),
          getOptions: () => [
            { value: false, label: 'activé', description: 'Son actif sur le haut-parleur du CoreS3', available: true },
            { value: true, label: 'muet', description: 'Coupe la sortie haut-parleur', available: true },
          ],
        },
        { type: 'text', value: '.' },
        { type: 'break' },
        { type: 'text', value: 'Phrase d’essai : « ' },
        {
          type: 'text-input',
          field: 'testPhrase',
          label: 'Phrase de test vocal',
          hint: 'Texte réellement prononcé par le CoreS3 lors de l’écoute de voix.',
          maxLength: 240,
          required: true,
          getValue: (state) => state.testPhrase || '',
          getDisplay: (state) => truncateForSentence(state.testPhrase, 76),
        },
        { type: 'text', value: ' »' },
      ];

    case 'actions':
      return [
        { type: 'text', value: 'Les actions personnalisées ' },
        {
          type: 'unavailable',
          value: 'ne sont pas encore disponibles',
          reason: 'Le firmware v0.1.0.2 / VoiceKit v0.6.7.2 n’expose aucune action domotique ou GPIO configurable.',
        },
        { type: 'text', value: ' avec cette version du firmware.' },
      ];

    case 'connection':
      return [
        {
          type: 'conditional',
          when: (state) => state.connectionState === 'connected',
          tokens: [
            { type: 'text', value: 'Mon ' },
            {
              type: 'readonly',
              label: 'Carte détectée',
              tone: 'good',
              getDisplay: (state) => state.deviceInfo?.board || 'M5Stack-CoreS3',
            },
            { type: 'text', value: ' est connecté au PC par ' },
            { type: 'readonly', label: 'Interface', tone: 'good', getDisplay: () => 'USB' },
            { type: 'text', value: ' (firmware ' },
            {
              type: 'readonly',
              label: 'Version firmware',
              tone: 'neutral',
              getDisplay: (state) => (state.deviceInfo?.version ? `v${state.deviceInfo.version}` : '—'),
            },
            { type: 'text', value: ', VoiceKit ' },
            {
              type: 'readonly',
              label: 'Version VoiceKit',
              tone: 'neutral',
              getDisplay: (state) => (state.deviceInfo?.voiceKitVersion ? `v${state.deviceInfo.voiceKitVersion}` : '—'),
            },
            { type: 'text', value: ').' },
            { type: 'break' },
            { type: 'text', value: 'La connexion Wi-Fi est ' },
            {
              type: 'readonly',
              label: 'État Wi-Fi réel',
              getTone: (state) => (state.deviceStatus?.wifiConnected ? 'good' : 'warn'),
              getDisplay: (state) => {
                if (!state.deviceStatus) return 'en cours de lecture';
                if (state.deviceStatus.wifiConnected) return 'active';
                return state.deviceStatus.wifiConfigured ? 'indisponible' : 'non configurée';
              },
            },
            {
              type: 'conditional',
              when: (state) => Boolean(state.deviceStatus?.wifiConnected),
              tokens: [
                { type: 'text', value: ' avec un signal de ' },
                {
                  type: 'readonly',
                  label: 'RSSI Wi-Fi mesuré',
                  tone: 'neutral',
                  getDisplay: (state) => `${state.deviceStatus.rssiDbm} dBm`,
                },
              ],
            },
            { type: 'text', value: '.' },
            { type: 'break' },
            { type: 'text', value: 'Le service Gemini est ' },
            {
              type: 'readonly',
              label: 'Clé API Gemini (secrets.h)',
              getTone: (state) => (state.deviceStatus?.geminiKeyAvailable ? 'good' : 'warn'),
              getDisplay: (state) => (state.deviceStatus?.geminiKeyAvailable ? 'disponible' : 'indisponible'),
            },
            { type: 'text', value: ' et OpenAI est ' },
            {
              type: 'readonly',
              label: 'Clé API OpenAI (secrets.h)',
              getTone: (state) => (state.deviceStatus?.openaiKeyAvailable ? 'good' : 'warn'),
              getDisplay: (state) => (state.deviceStatus?.openaiKeyAvailable ? 'disponible' : 'indisponible'),
            },
            { type: 'text', value: '. Session IA : ' },
            {
              type: 'readonly',
              label: 'Session IA active',
              tone: 'neutral',
              getDisplay: (state) => state.deviceStatus?.sessionState || '—',
            },
            { type: 'text', value: '.' },
          ],
        },
        {
          type: 'conditional',
          when: (state) => state.connectionState !== 'connected',
          tokens: [
            { type: 'text', value: 'Mon CoreS3 est actuellement ' },
            {
              type: 'readonly',
              label: 'État USB',
              tone: 'warn',
              getDisplay: (state) => (state.connectionState === 'connecting' ? 'en cours de connexion' : 'déconnecté'),
            },
            { type: 'text', value: '.' },
            { type: 'break' },
            {
              type: 'text',
              value: 'Connecte le CoreS3 en USB pour lire son état Wi-Fi réel et la disponibilité des services IA.',
            },
          ],
        },
      ];

    case 'advanced':
      return [
        { type: 'text', value: 'Accède aux réglages techniques de capture, aux diagnostics temps réel, aux journaux série et au ' },
        {
          type: 'action',
          action: 'switch-expert',
          label: 'mode Expert complet',
          title: 'Ouvrir l’interface Expert complète',
          disabled: false,
        },
        { type: 'text', value: '.' },
      ];

    default:
      return [];
  }
}
