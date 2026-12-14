/**
 * Registre des applications réelles de VoiceKit Studio v0.7.0.
 * Ne contient que des applications réellement fonctionnelles sur CoreS3 :
 *   1. Assistant personnel (personal-assistant) — application native par défaut
 *   2. Quiz interactif (interactive-quiz) — moteur de quiz déclaratif JSON
 */

import { APPLICATION_SCHEMA_VERSION } from './applicationSchema.js';

export const PERSONAL_ASSISTANT_APP_ID = 'personal-assistant';
export const INTERACTIVE_QUIZ_APP_ID = 'interactive-quiz';

export function createPersonalAssistantDefinition() {
  return {
    schemaVersion: APPLICATION_SCHEMA_VERSION,
    id: PERSONAL_ASSISTANT_APP_ID,
    version: '1.0.0',
    name: {
      fr: 'Assistant personnel',
      en: 'Personal Assistant',
    },
    type: 'assistant',
    capabilities: ['display', 'touch', 'microphone', 'speaker'],
    optionalCapabilities: ['tts', 'stt'],
  };
}

export function createApplicationRegistry() {
  const entries = [
    {
      id: PERSONAL_ASSISTANT_APP_ID,
      type: 'assistant',
      version: '1.0.0',
      icon: 'assistant',
      name: {
        fr: 'Assistant personnel',
        en: 'Personal Assistant',
      },
      description: {
        fr: 'Discutez librement avec votre assistant vocal Gemini ou OpenAI.',
        en: 'Talk freely with your Gemini or OpenAI voice assistant.',
      },
      capabilities: ['display', 'touch', 'microphone', 'speaker'],
      requiresAppEngine: false,
      configurableView: 'studio',
    },
    {
      id: INTERACTIVE_QUIZ_APP_ID,
      type: 'quiz',
      version: '0.1.0',
      icon: 'quiz',
      name: {
        fr: 'Quiz interactif',
        en: 'Interactive Quiz',
      },
      description: {
        fr: 'Questions à choix multiples avec score calculé sur le CoreS3, en mode tactile et vocal.',
        en: 'Multiple-choice quiz with on-device scoring, supporting touch and voice playback.',
      },
      capabilities: ['display', 'touch'],
      optionalCapabilities: ['tts', 'stt'],
      requiresAppEngine: true,
      configurableView: 'quiz-config',
      definitionPath: 'apps/interactive-quiz.json',
    },
  ];

  return {
    list() {
      return entries.map((e) => ({ ...e }));
    },
    getById(id) {
      return entries.find((e) => e.id === id) || null;
    },
    has(id) {
      return entries.some((e) => e.id === id);
    },
  };
}
