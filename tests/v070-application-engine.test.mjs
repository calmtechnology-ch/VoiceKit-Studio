import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  INTERACTIVE_QUIZ_APP_ID,
  PERSONAL_ASSISTANT_APP_ID,
  createApplicationRegistry,
  createPersonalAssistantDefinition,
} from '../public/js/apps/applicationRegistry.js';
import {
  MAX_APPLICATION_BYTES,
  checkHardwareCapabilities,
  computeCrc32Hex,
  findSecretInApplication,
  validateApplicationDefinition,
} from '../public/js/apps/applicationSchema.js';
import { createApplicationTransferManager } from '../public/js/apps/applicationTransfer.js';
import {
  buildQuizApplicationDefinition,
  buildQuizSentenceTokens,
  computeQuizScore,
  getQuizTopics,
  normalizeQuizSettings,
  selectQuizQuestionOrder,
} from '../public/js/apps/quizConfig.js';
import { createDefaultConfig, validateConfig } from '../public/js/configuration.js';
import { translate } from '../public/js/language.js';
import { APP_VERSION, APP_VIEWS, resolveAppView } from '../public/js/views/viewRouter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const QUIZ_JSON_PATH = path.join(ROOT, 'public', 'apps', 'interactive-quiz.json');
const QUIZ_CATALOG = JSON.parse(fs.readFileSync(QUIZ_JSON_PATH, 'utf8'));

test('v0.7.0 — Registre des applications : expose uniquement Assistant personnel et Quiz interactif', () => {
  const registry = createApplicationRegistry();
  const list = registry.list();
  assert.equal(list.length, 2);
  assert.deepEqual(
    list.map((a) => a.id),
    [PERSONAL_ASSISTANT_APP_ID, INTERACTIVE_QUIZ_APP_ID]
  );
  assert.equal(registry.has(PERSONAL_ASSISTANT_APP_ID), true);
  assert.equal(registry.has(INTERACTIVE_QUIZ_APP_ID), true);
  assert.equal(registry.has('fake-demo-app'), false);
  assert.equal(APP_VERSION, '0.7.0');
});

test('v0.7.0 — Catalogue Quiz JSON : 3 thèmes FR/EN >= 5 questions chacun, 3 réponses et zéro secret', () => {
  assert.equal(findSecretInApplication(QUIZ_CATALOG), null);
  const topics = getQuizTopics(QUIZ_CATALOG);
  assert.equal(topics.length, 3);
  assert.deepEqual(
    topics.map((t) => t.id),
    ['general', 'geography', 'science']
  );

  for (const topic of topics) {
    assert.ok(topic.questions.length >= 5, `Thème ${topic.id} doit contenir au moins 5 questions`);
    const def = buildQuizApplicationDefinition({ topic: topic.id, questionCount: topic.questions.length }, QUIZ_CATALOG);
    const check = validateApplicationDefinition(def, {
      hardwareCapabilities: ['display', 'touch', 'microphone', 'speaker', 'storage'],
    });
    assert.equal(check.valid, true, `Validation échouée pour ${topic.id}: ${check.errors.join(', ')}`);
    assert.ok(check.byteSize < MAX_APPLICATION_BYTES);
    assert.equal(check.crc32.length, 8);
  }
});

test('v0.7.0 — Validation JSON : rejette secrets, capacités incompatibles, schémas et questions invalides', () => {
  const validQuiz = buildQuizApplicationDefinition({ topic: 'geography', questionCount: 5 }, QUIZ_CATALOG);
  assert.equal(validateApplicationDefinition(validQuiz).valid, true);

  // Rejet clé API dans un champ interdit
  const withSecretKey = { ...validQuiz, apiKey: 'my-secret-value' };
  const secretKeyCheck = validateApplicationDefinition(withSecretKey);
  assert.equal(secretKeyCheck.valid, false);
  assert.match(secretKeyCheck.errors.join(' '), /secret/i);

  // Rejet motif clé API dans un texte de question
  const withSecretPattern = structuredClone(validQuiz);
  withSecretPattern.questions[0].text.fr = 'Utilisez AIzaSyDummyFakeKey12345678901234567890';
  assert.equal(validateApplicationDefinition(withSecretPattern).valid, false);

  // Rejet capacité matérielle absente
  const needsLeds = { ...validQuiz, capabilities: ['display', 'touch', 'leds'] };
  const capCheck = validateApplicationDefinition(needsLeds, {
    hardwareCapabilities: ['display', 'touch', 'microphone', 'speaker', 'storage'],
  });
  assert.equal(capCheck.valid, false);
  assert.match(capCheck.errors.join(' '), /leds/i);

  // Vérification helper capacités (tts couvert par speaker)
  assert.equal(checkHardwareCapabilities(['display', 'tts'], ['display', 'speaker']).compatible, true);
  assert.equal(checkHardwareCapabilities(['display', 'sensors'], ['display', 'touch']).compatible, false);

  // Rejet schemaVersion invalide et correctIndex hors bornes
  assert.equal(validateApplicationDefinition({ ...validQuiz, schemaVersion: 99 }).valid, false);
  const badCorrect = structuredClone(validQuiz);
  badCorrect.questions[0].correctIndex = 3;
  assert.equal(validateApplicationDefinition(badCorrect).valid, false);
});

test('v0.7.0 — Configuration Quiz : limite questionCount au thème et génère phrases FR/EN sans crochets', () => {
  const norm = normalizeQuizSettings({ topic: 'science', questionCount: 99, language: 'en-GB' }, QUIZ_CATALOG);
  assert.equal(norm.topic, 'science');
  assert.equal(norm.questionCount, 6);
  assert.equal(norm.language, 'en-US');

  const tokensFr = buildQuizSentenceTokens(QUIZ_CATALOG, false);
  const textFr = tokensFr.filter((t) => t.type === 'text').map((t) => t.value).join('');
  assert.ok(!textFr.includes('[') && !textFr.includes(']'));
  assert.match(textFr, /Je souhaite faire un quiz de/);

  const tokensEn = buildQuizSentenceTokens(QUIZ_CATALOG, true);
  const textEn = tokensEn.filter((t) => t.type === 'text').map((t) => t.value).join('');
  assert.ok(!textEn.includes('[') && !textEn.includes(']'));
  assert.match(textEn, /I want to take a/);
});

test('v0.7.0 — Ordre aléatoire sans répétition et calcul déterministe du score', () => {
  const geo = buildQuizApplicationDefinition({ topic: 'geography', questionCount: 5 }, QUIZ_CATALOG);

  for (let run = 0; run < 20; run++) {
    const order = selectQuizQuestionOrder(geo.questions, 5, true);
    assert.equal(order.length, 5);
    assert.equal(new Set(order).size, 5, 'Aucune répétition de question autorisée');
  }

  const seqOrder = selectQuizQuestionOrder(geo.questions, 4, false);
  assert.deepEqual(seqOrder, [0, 1, 2, 3]);

  const answers = seqOrder.map((qIdx, pos) => (pos < 3 ? geo.questions[qIdx].correctIndex : (geo.questions[qIdx].correctIndex + 1) % 3));
  const result = computeQuizScore(geo.questions, seqOrder, answers);
  assert.equal(result.score, 3);
  assert.equal(result.total, 4);
  assert.equal(result.percent, 75);
});

test('v0.7.0 — Transfert fragmenté CRC32 : prévisualisation, activation, retour assistant et déconnexion USB', async () => {
  const sentCommands = [];
  let persistedId = PERSONAL_ASSISTANT_APP_ID;
  let activeId = PERSONAL_ASSISTANT_APP_ID;
  let chunksBuf = '';
  let failOnChunk = -1;

  const mockSerial = {
    async sendCommand(cmd, data) {
      sentCommands.push({ cmd, data });
      if (cmd === 'activate_application' || cmd === 'preview_application') {
        const def = data.definition;
        activeId = def.id;
        if (cmd === 'activate_application') persistedId = def.id;
        return { ok: true, data: { id: activeId, type: def.type, preview: cmd === 'preview_application', persistedId } };
      }
      if (cmd === 'app_transfer_begin') {
        chunksBuf = '';
        return { ok: true, data: { accepted: true, transferId: data.transferId } };
      }
      if (cmd === 'app_transfer_chunk') {
        if (data.index === failOnChunk) {
          throw new Error('Port série déconnecté pendant le transfert.');
        }
        chunksBuf += data.chunk;
        return { ok: true, data: { transferId: data.transferId, index: data.index, receivedBytes: chunksBuf.length } };
      }
      if (cmd === 'app_transfer_commit') {
        const parsed = JSON.parse(chunksBuf);
        const beginCmd = sentCommands.findLast((c) => c.cmd === 'app_transfer_begin');
        assert.equal(computeCrc32Hex(chunksBuf), beginCmd.data.crc32);
        activeId = parsed.id;
        if (beginCmd.data.mode === 'activate') persistedId = parsed.id;
        return { ok: true, data: { committed: true, id: activeId, type: parsed.type, persistedId } };
      }
      if (cmd === 'app_transfer_abort') {
        chunksBuf = '';
        return { ok: true, data: { aborted: true } };
      }
      return { ok: true, data: {} };
    },
  };

  const transfer = createApplicationTransferManager({ serialClient: mockSerial });
  const baseGeo = buildQuizApplicationDefinition({ topic: 'geography', questionCount: 5 }, QUIZ_CATALOG);
  const baseSci = buildQuizApplicationDefinition({ topic: 'science', questionCount: 6 }, QUIZ_CATALOG);
  // Quiz multi-questions (> 2400 octets) pour exercer le transfert fragmenté + CRC32
  const quizDef = {
    ...baseGeo,
    questions: [...baseGeo.questions, ...baseSci.questions],
  };

  // 1. Prévisualisation temporaire (ne modifie pas persistedId)
  const prevRes = await transfer.sendApplication(quizDef, { mode: 'preview' });
  assert.equal(prevRes.id, INTERACTIVE_QUIZ_APP_ID);
  assert.equal(persistedId, PERSONAL_ASSISTANT_APP_ID);

  // 2. Activation persistante
  const actRes = await transfer.sendApplication(quizDef, { mode: 'activate' });
  assert.equal(actRes.id, INTERACTIVE_QUIZ_APP_ID);
  assert.equal(persistedId, INTERACTIVE_QUIZ_APP_ID);

  // 3. Déconnexion USB en plein transfert : erreur remontée proprement et persistedId intact
  failOnChunk = 1;
  await assert.rejects(
    () => transfer.sendApplication(quizDef, { mode: 'activate' }),
    /déconnecté/i
  );
  assert.equal(persistedId, INTERACTIVE_QUIZ_APP_ID);
  failOnChunk = -1;

  // 4. Retour à l'assistant personnel (transfert direct <= 2400 octets)
  const assistantRes = await transfer.sendApplication(createPersonalAssistantDefinition(), { mode: 'activate' });
  assert.equal(assistantRes.id, PERSONAL_ASSISTANT_APP_ID);
  assert.equal(persistedId, PERSONAL_ASSISTANT_APP_ID);
});

test('v0.7.0 — Compatibilité v0.4.1, routage vue Applications, traductions FR/EN et conservation réglages VoiceKit', () => {
  // Routage connecté vers Applications
  const route = resolveAppView({
    connectionState: 'connected',
    deviceLoadState: 'ready',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.1', protocolVersion: 1 },
    capabilities: { supportsProvisioning: true, supportsApplications: false },
    setupStatus: { wifiConfigured: true, wifiConnected: true, geminiKeyAvailable: true },
    deviceStatus: { state: 'READY', wifiConnected: true, provider: 'gemini' },
    connectedView: APP_VIEWS.APPLICATIONS,
  });
  assert.equal(route.view, APP_VIEWS.APPLICATIONS);

  // Traductions FR -> EN
  assert.equal(translate('Applications'), 'Applications');
  assert.equal(translate('Quiz activé et enregistré sur votre CoreS3.'), 'Quiz activated and saved on your CoreS3.');
  assert.equal(translate('Assistant personnel activé sur votre CoreS3.'), 'Personal Assistant activated on your CoreS3.');

  // Conservation des réglages VoiceKit par défaut
  const defaultCfg = createDefaultConfig();
  assert.equal(validateConfig(defaultCfg).valid, true);
});
