import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  INTERACTIVE_QUIZ_APP_ID,
  PERSONAL_ASSISTANT_APP_ID,
  STT_EXAMPLE_APP_ID,
  TTS_EXAMPLE_APP_ID,
  VOICE_COMMANDS_APP_ID,
  createApplicationRegistry,
} from '../public/js/apps/applicationRegistry.js';
import {
  buildExampleCodeBundle,
  escapeCppString,
  generateSecretsExampleHeader,
} from '../public/js/apps/exampleCodeGenerator.js';
import { EXAMPLES_I18N, tExample } from '../public/js/apps/examplesI18n.js';
import { createInitialQuizSettings, normalizeQuizSettings } from '../public/js/apps/quizConfig.js';
import {
  ALLOWED_VOICE_COMMANDS,
  isAllowedLocalCommand,
  matchVoiceCommandTranscript,
} from '../public/js/apps/voiceCommandsEngine.js';
import { APP_VERSION } from '../public/js/views/viewRouter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('v0.7.1 — Ordre obligatoire des onglets : Mon assistant | Applications | Mon CoreS3', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const idxAssistant = html.indexOf('id="nav-assistant"');
  const idxApplications = html.indexOf('id="nav-applications"');
  const idxDevice = html.indexOf('id="nav-device"');
  assert.ok(idxAssistant > 0 && idxApplications > 0 && idxDevice > 0);
  assert.ok(idxAssistant < idxApplications, 'Mon assistant doit précéder Applications');
  assert.ok(idxApplications < idxDevice, 'Applications doit précéder Mon CoreS3');
  assert.match(html, /id="code-viewer-dialog"/);
  assert.equal(APP_VERSION, '0.7.2');
});

test('v0.7.1 — Catalogue des 5 applications réelles + extensibilité via register()', () => {
  const registry = createApplicationRegistry();
  const list = registry.list();
  assert.equal(list.length, 5);
  assert.deepEqual(
    list.map((a) => a.id),
    [
      TTS_EXAMPLE_APP_ID,
      STT_EXAMPLE_APP_ID,
      PERSONAL_ASSISTANT_APP_ID,
      VOICE_COMMANDS_APP_ID,
      INTERACTIVE_QUIZ_APP_ID,
    ]
  );

  for (const app of list) {
    assert.ok(app.name?.fr && app.name?.en);
    assert.ok(app.description?.fr && app.description?.en);
    assert.ok(app.featureTag?.fr && app.featureTag?.en);
    assert.ok(Array.isArray(app.voiceKitFeatures) && app.voiceKitFeatures.length > 0);
    assert.ok(app.pedagogy?.discover?.fr && app.pedagogy?.discover?.en);
    assert.ok(Array.isArray(app.pedagogy?.pipeline?.fr) && app.pedagogy.pipeline.fr.length >= 3);
    assert.ok(app.codeSource?.githubUrl?.startsWith('https://github.com/calmtechnology-ch/VoiceKit'));
    assert.ok(['try', 'autonomous'].includes(app.executionMode));
  }

  // Extensibilité : ajout d'un futur exemple sans modifier le cœur
  registry.register({
    id: 'talking-clock',
    name: { fr: 'Horloge parlante', en: 'Talking Clock' },
    description: { fr: 'Annonce l’heure.', en: 'Speaks the time.' },
  });
  assert.equal(registry.has('talking-clock'), true);
});

test('v0.7.1 — Commandes vocales autorisées (liste fermée) et rejet des commandes inconnues', () => {
  assert.equal(ALLOWED_VOICE_COMMANDS.length, 8);

  const cases = [
    ['Affiche un écran rouge', 'set_screen_color', 'red'],
    ['Show a blue screen', 'set_screen_color', 'blue'],
    ['Affiche un écran vert', 'set_screen_color', 'green'],
    ['Augmente le volume', 'adjust_volume', 'up'],
    ['Decrease the volume', 'adjust_volume', 'down'],
    ['Affiche un cercle', 'draw_shape', 'circle'],
    ['Show a square', 'draw_shape', 'square'],
    ['Efface l’écran', 'clear_screen', ''],
  ];

  for (const [phrase, expectedCmd, expectedParam] of cases) {
    const res = matchVoiceCommandTranscript(phrase);
    assert.equal(res.recognized, true, `Devrait reconnaître: ${phrase}`);
    assert.equal(res.command, expectedCmd);
    assert.equal(res.param, expectedParam);
    assert.equal(isAllowedLocalCommand(res.command, res.param), true);
  }

  // Commandes inconnues ou tentatives hors liste fermée -> rejet strict
  assert.equal(matchVoiceCommandTranscript('Exécute rm -rf /').recognized, false);
  assert.equal(matchVoiceCommandTranscript('').recognized, false);
  assert.equal(isAllowedLocalCommand('exec_shell', 'ls'), false);
  assert.equal(isAllowedLocalCommand('set_screen_color', 'purple'), false);
});

test('v0.7.1 — Quiz interactif : langue initiale alignée sur l’interface FR / EN', () => {
  const quizCatalog = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public', 'apps', 'interactive-quiz.json'), 'utf8')
  );
  const frInit = normalizeQuizSettings(createInitialQuizSettings('fr-CH'), quizCatalog);
  const enInit = normalizeQuizSettings(createInitialQuizSettings('en-US'), quizCatalog);
  assert.equal(frInit.language, 'fr-CH');
  assert.equal(enInit.language, 'en-US');
});

test('v0.7.1 — Dictionnaire bilingue FR / EN complet et sans clés manquantes', () => {
  const frKeys = Object.keys(EXAMPLES_I18N.fr).sort();
  const enKeys = Object.keys(EXAMPLES_I18N.en).sort();
  assert.deepEqual(frKeys, enKeys);
  assert.equal(tExample('catalog.title', false), 'Applications');
  assert.equal(tExample('catalog.title', true), 'Applications');
  assert.match(tExample('catalog.compat.banner', true, { version: '0.5.0' }), /v0\.5\.0/);
});

test('v0.7.1 — Générateur Voir le code : 5 exemples C++ réels, échappement sûr, zéro secret, zéro setRotation(1)', () => {
  assert.equal(escapeCppString('Bonjour "CoreS3" \\ test\nligne 2'), 'Bonjour \\"CoreS3\\" \\\\ test\\nligne 2');

  const appIds = [
    TTS_EXAMPLE_APP_ID,
    STT_EXAMPLE_APP_ID,
    PERSONAL_ASSISTANT_APP_ID,
    VOICE_COMMANDS_APP_ID,
    INTERACTIVE_QUIZ_APP_ID,
  ];

  const secretPatterns = [/AIza[0-9A-Za-z_-]{20,}/, /sk-[A-Za-z0-9_-]{20,}/];

  for (const id of appIds) {
    const bundle = buildExampleCodeBundle(
      id,
      {
        text: 'Bonjour "VoiceKit" !',
        provider: 'openai',
        voice: 'coral',
        language: 'fr-FR',
        volume: 75,
        maxDurationSec: 15,
      },
      false
    );

    assert.ok(bundle.code.includes('#include <VoiceKit.h>'));
    assert.ok(bundle.code.includes('#include "secrets.example.h"'));
    assert.ok(!bundle.code.includes('setRotation(1)'), `${id} ne doit jamais utiliser setRotation(1) sur CoreS3`);
    assert.ok(bundle.githubUrl.startsWith('https://github.com/calmtechnology-ch/VoiceKit'));
    assert.ok(bundle.functions.length >= 3);

    for (const pat of secretPatterns) {
      assert.equal(pat.test(bundle.code), false, `Secret détecté dans ${id}`);
    }
  }

  // Reflet des paramètres utilisateur dans le projet TTS (AppConfig.h + main.cpp)
  const ttsBundle = buildExampleCodeBundle(
    TTS_EXAMPLE_APP_ID,
    { text: 'Test "échappé"', provider: 'openai', voice: 'coral', language: 'en-US', volume: 80 },
    true
  );
  const ttsConfigH = ttsBundle.files.find((f) => f.path === 'include/AppConfig.h')?.content || '';
  assert.ok(ttsConfigH.includes('VoiceProviderType::OPENAI'));
  assert.ok(ttsConfigH.includes('kVoice = "coral"'));
  assert.ok(ttsConfigH.includes('kLanguage = "en-US"'));
  assert.ok(ttsConfigH.includes('kVolume = 80'));
  assert.ok(ttsConfigH.includes('Test \\"échappé\\"'));

  const secretsH = generateSecretsExampleHeader();
  assert.ok(secretsH.includes('WIFI_SSID'));
  assert.ok(secretsH.includes('GEMINI_API_KEY'));
  assert.ok(secretsH.includes('OPENAI_API_KEY'));
});
