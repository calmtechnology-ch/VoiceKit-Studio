import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  INTERACTIVE_QUIZ_APP_ID,
  PERSONAL_ASSISTANT_APP_ID,
  STT_EXAMPLE_APP_ID,
  TTS_EXAMPLE_APP_ID,
  VOICE_COMMANDS_APP_ID,
} from '../public/js/apps/applicationRegistry.js';
import {
  PROJECT_ARCHIVE_MAP,
  VOICEKIT_PINNED_GIT_URL,
  buildStandaloneProject,
  escapeCppString,
} from '../public/js/apps/exampleCodeGenerator.js';
import { createZipArchive } from '../public/js/apps/zipBuilder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const QUIZ_CATALOG = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public', 'apps', 'interactive-quiz.json'), 'utf8')
);

const ALL_APP_IDS = [
  TTS_EXAMPLE_APP_ID,
  STT_EXAMPLE_APP_ID,
  PERSONAL_ASSISTANT_APP_ID,
  VOICE_COMMANDS_APP_ID,
  INTERACTIVE_QUIZ_APP_ID,
];

test('v0.7.2 — Noms d’archives fixes, structure PlatformIO et dépendance VoiceKit épinglée pour les 5 projets', () => {
  const expectedArchives = {
    'tts-speak': 'VoiceKit-TTS.zip',
    'stt-transcribe': 'VoiceKit-STT.zip',
    'personal-assistant': 'VoiceKit-Assistant-CoreS3.zip',
    'voice-commands': 'VoiceKit-Commandes.zip',
    'interactive-quiz': 'VoiceKit-Quiz.zip',
  };

  for (const appId of ALL_APP_IDS) {
    const project = buildStandaloneProject(appId, {}, { isEnglish: false, quizCatalog: QUIZ_CATALOG });
    assert.equal(project.archiveName, expectedArchives[appId]);
    assert.equal(project.rootDir, expectedArchives[appId].replace(/\.zip$/, ''));
    assert.equal(PROJECT_ARCHIVE_MAP[appId], project.rootDir);

    const filePaths = project.files.map((f) => f.path);
    assert.ok(filePaths.includes('platformio.ini'), `${appId}: platformio.ini requis`);
    assert.ok(filePaths.includes('src/main.cpp'), `${appId}: src/main.cpp requis`);
    assert.ok(filePaths.includes('include/AppConfig.h'), `${appId}: include/AppConfig.h requis`);
    assert.ok(filePaths.includes('include/secrets.example.h'), `${appId}: include/secrets.example.h requis`);
    assert.ok(filePaths.includes('README.md'), `${appId}: README.md requis`);
    assert.ok(filePaths.includes('.gitignore'), `${appId}: .gitignore requis`);
    assert.ok(!filePaths.includes('include/secrets.h'), `${appId}: secrets.h ne doit jamais être inclus`);

    const pioIni = project.files.find((f) => f.path === 'platformio.ini').content;
    assert.ok(pioIni.includes('[env:m5stack-cores3]'));
    assert.ok(pioIni.includes('platform = espressif32@6.9.0'));
    assert.ok(pioIni.includes('m5stack/M5CoreS3@1.0.0'));
    assert.ok(pioIni.includes('m5stack/M5Unified@0.2.23'));
    assert.ok(pioIni.includes('bblanchon/ArduinoJson@7.2.1'));
    assert.ok(pioIni.includes(VOICEKIT_PINNED_GIT_URL));
    assert.ok(pioIni.includes('-std=gnu++17'));
    assert.ok(pioIni.includes('-DBOARD_HAS_PSRAM'));
    assert.ok(pioIni.includes('-DVOXCORE_AUDIO_MODE=2'));
    assert.ok(pioIni.includes('default_16MB.csv'));
    assert.ok(pioIni.includes('monitor_speed = 115200'));
    assert.ok(!pioIni.includes('VOICEKIT_GENERIC_FIRMWARE'));
    assert.ok(!pioIni.includes('upload_port'));
    assert.ok(!pioIni.includes('symlink://'));

    const gitignore = project.files.find((f) => f.path === '.gitignore').content;
    assert.ok(gitignore.includes('include/secrets.h'));
    assert.ok(gitignore.includes('.pio/'));

    const mainCpp = project.files.find((f) => f.path === 'src/main.cpp').content;
    assert.ok(!mainCpp.includes('setRotation(1)'), `${appId}: interdit setRotation(1) sur CoreS3`);
    assert.ok(mainCpp.includes('hasValidCredentials()'), `${appId}: doit bloquer l’envoi de clés factices`);
  }
});

test('v0.7.2 — Écart corrigé #1 : Commandes vocales transmet exactement le volume (y compris 0 et 67)', () => {
  const p67 = buildStandaloneProject(
    VOICE_COMMANDS_APP_ID,
    { provider: 'openai', language: 'fr-CH', volume: 67 },
    { isEnglish: false }
  );
  const cfg67 = p67.files.find((f) => f.path === 'include/AppConfig.h').content;
  assert.ok(cfg67.includes('kProvider = VoiceProviderType::OPENAI'));
  assert.ok(cfg67.includes('kLanguage = "fr-CH"'));
  assert.ok(cfg67.includes('kInitialVolume = 67'));
  assert.ok(p67.files.some((f) => f.path === 'include/Commandes.h'));
  assert.ok(p67.summaryItems.some((it) => it.value === '67 %'));

  const p0 = buildStandaloneProject(
    VOICE_COMMANDS_APP_ID,
    { provider: 'gemini', language: 'en-US', volume: 0 },
    { isEnglish: true }
  );
  const cfg0 = p0.files.find((f) => f.path === 'include/AppConfig.h').content;
  assert.ok(cfg0.includes('kInitialVolume = 0'), 'Le volume 0 ne doit pas retomber à 65');
  assert.ok(cfg0.includes('kProvider = VoiceProviderType::GEMINI'));
});

test('v0.7.2 — Écart corrigé #2 : Quiz interactif exporte le vrai thème, >2 questions, zéro fuite d’autre thème et mode hors ligne', () => {
  const project = buildStandaloneProject(
    INTERACTIVE_QUIZ_APP_ID,
    {
      provider: 'openai',
      volume: 55,
      topic: 'science',
      questionCount: 4,
      language: 'fr-CH',
      voiceEnabled: false,
      randomOrder: false,
      feedback: 'final',
    },
    { isEnglish: false, quizCatalog: QUIZ_CATALOG }
  );

  const cfgH = project.files.find((f) => f.path === 'include/AppConfig.h').content;
  const dataH = project.files.find((f) => f.path === 'include/QuizData.h').content;
  const mainCpp = project.files.find((f) => f.path === 'src/main.cpp').content;

  assert.ok(cfgH.includes('kQuizTopicId = "science"'));
  assert.ok(cfgH.includes('kQuizQuestionCount = 4'));
  assert.ok(cfgH.includes('kQuizVoiceEnabled = false'));
  assert.ok(cfgH.includes('kQuizRandomOrder = false'));
  assert.ok(cfgH.includes('kQuizImmediateFeedback = false'));

  // Doit contenir les questions Sciences (ex: H2O, Mars) et AUCUNE question Géographie (ex: Berne, Nil)
  assert.ok(dataH.includes('H2O'));
  assert.ok(dataH.includes('Mars'));
  assert.ok(!dataH.includes('Capitale de la Suisse'));
  assert.ok(!dataH.includes('Berne'));
  assert.ok(!dataH.includes('Le Nil'));

  // Mode tactile hors ligne même si voiceEnabled = true
  const voiceOnQuiz = buildStandaloneProject(
    INTERACTIVE_QUIZ_APP_ID,
    { topic: 'general', questionCount: 5, language: 'en-US', voiceEnabled: true },
    { isEnglish: true, quizCatalog: QUIZ_CATALOG }
  );
  const voiceOnData = voiceOnQuiz.files.find((f) => f.path === 'include/QuizData.h').content;
  assert.ok(voiceOnData.includes('Mona Lisa'));
  assert.ok(!voiceOnData.includes('Mount Fuji'));
  assert.ok(mainCpp.includes('if (kQuizVoiceEnabled && hasValidCredentials())'));
});

test('v0.7.2 — TTS exact (OpenAI, Ballad, fr-CH, 67 %, phrase personnalisée) + Assistant (ton/longueur) + FR/EN distincts', () => {
  const tts = buildStandaloneProject(
    TTS_EXAMPLE_APP_ID,
    {
      text: 'Bonjour Philippe, ceci est mon premier exemple VoiceKit.',
      provider: 'openai',
      voice: 'ballad',
      language: 'fr-CH',
      volume: 67,
    },
    { isEnglish: true }
  );
  const ttsCfg = tts.files.find((f) => f.path === 'include/AppConfig.h').content;
  const ttsReadme = tts.files.find((f) => f.path === 'README.md').content;
  assert.ok(ttsCfg.includes('VoiceProviderType::OPENAI'));
  assert.ok(ttsCfg.includes('kVoice = "ballad"'));
  assert.ok(ttsCfg.includes('kLanguage = "fr-CH"'));
  assert.ok(ttsCfg.includes('kVolume = 67'));
  assert.ok(ttsCfg.includes('Bonjour Philippe, ceci est mon premier exemple VoiceKit.'));
  assert.ok(ttsReadme.includes('## Exported Configuration'), 'README doit suivre la langue UI EN');
  assert.ok(ttsReadme.includes('French (Switzerland)'), 'La langue exportée fr-CH reste distincte de la langue UI EN');

  const assistant = buildStandaloneProject(
    PERSONAL_ASSISTANT_APP_ID,
    {
      assistantName: 'Nova',
      provider: 'gemini',
      voice: 'Kore',
      language: 'fr-CH',
      volume: 72,
      tone: 'calm',
      responseLength: 'detailed',
      systemPrompt: 'Tu guides les visiteurs du musée.',
    },
    { isEnglish: false }
  );
  const asstCfg = assistant.files.find((f) => f.path === 'include/AppConfig.h').content;
  assert.ok(asstCfg.includes('kAssistantName = "Nova"'));
  assert.ok(asstCfg.includes('kTone = "calm"'));
  assert.ok(asstCfg.includes('explications detaillees'));
});

test('v0.7.2 — Sécurité : sentinelles confidentielles exclues et échappement strict des caractères spéciaux', () => {
  const sentinels = [
    'SENTINEL_WIFI_SSID_9981',
    'SENTINEL_WIFI_PASS_7742',
    'AIzaSySENTINEL_GEMINI_KEY_1234567890',
    'sk-proj-SENTINEL_OPENAI_KEY_1234567890',
    'SENTINEL_DEVICE_ID_4411',
  ];

  const trickyText = `Bonjour "Philippe" 'CoreS3' \\ chemin\nligne 2\t<script>alert(1)</script> éèêàçœ\u0000\u0007\u001B`;
  const escaped = escapeCppString(trickyText);
  assert.ok(!escaped.includes('\u0000'));
  assert.ok(!escaped.includes('\u0007'));
  assert.ok(!escaped.includes('\u001B'));
  assert.ok(escaped.includes('\\"Philippe\\"'));
  assert.ok(escaped.includes('\\\\ chemin'));
  assert.ok(escaped.includes('\\nligne 2\\t'));

  for (const appId of ALL_APP_IDS) {
    const project = buildStandaloneProject(
      appId,
      {
        text: trickyText,
        systemPrompt: trickyText,
        assistantName: 'Test"Bot\\1',
        provider: 'openai',
        voice: 'ballad',
        language: 'fr-CH',
        volume: 67,
        // Injection volontaire de champs secrets dans l'objet d'entrée
        wifiSSID: sentinels[0],
        wifiSsid: sentinels[0],
        wifiPassword: sentinels[1],
        apiKey: sentinels[2],
        geminiApiKey: sentinels[2],
        openaiApiKey: sentinels[3],
        deviceId: sentinels[4],
        diagnostics: { secret: sentinels[3] },
      },
      { isEnglish: false, quizCatalog: QUIZ_CATALOG }
    );

    for (const file of project.files) {
      assert.ok(!file.path.includes('<script>'));
      for (const s of sentinels) {
        assert.equal(file.content.includes(s), false, `Fuite sentinelle ${s} dans ${appId}/${file.path}`);
      }
    }
    const summaryText = JSON.stringify(project.summaryItems);
    for (const s of sentinels) {
      assert.equal(summaryText.includes(s), false, `Fuite sentinelle ${s} dans le résumé de ${appId}`);
    }
  }
});

test('v0.7.2 — Intégrité des 5 archives ZIP vérifiée par un lecteur indépendant (Expand-Archive)', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-zip-verify-'));
  try {
    for (const appId of ALL_APP_IDS) {
      const project = buildStandaloneProject(
        appId,
        {
          text: 'Bonjour Philippe, ceci est mon premier exemple VoiceKit.',
          provider: 'openai',
          voice: 'ballad',
          language: 'fr-CH',
          volume: 67,
          topic: 'science',
          questionCount: 4,
        },
        { isEnglish: false, quizCatalog: QUIZ_CATALOG }
      );

      const zipBytes = createZipArchive(project.zipEntries);
      const zipPath = path.join(tmpDir, project.archiveName);
      const extractDir = path.join(tmpDir, `out-${appId}`);
      fs.writeFileSync(zipPath, zipBytes);

      execFileSync(
        'pwsh',
        [
          '-NoProfile',
          '-Command',
          `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        { stdio: 'pipe' }
      );

      const rootEntries = fs.readdirSync(extractDir);
      assert.deepEqual(rootEntries, [project.rootDir], `${project.archiveName} doit contenir un unique dossier racine`);

      const extractedRoot = path.join(extractDir, project.rootDir);
      assert.ok(fs.existsSync(path.join(extractedRoot, 'platformio.ini')));

      for (const file of project.files) {
        const extractedPath = path.join(extractedRoot, ...file.path.split('/'));
        assert.ok(fs.existsSync(extractedPath), `Fichier manquant après extraction : ${file.path}`);
        const extractedContent = fs.readFileSync(extractedPath, 'utf8');
        assert.equal(extractedContent, file.content, `Égalité exacte aperçu/extrait pour ${project.archiveName}/${file.path}`);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
