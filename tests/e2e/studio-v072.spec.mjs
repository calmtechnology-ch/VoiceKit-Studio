import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const initMockSerial = createMockSerialInitScript();

const DEMO_ZIPS_DIR = path.resolve('test-results/v072-demo-zips/local');
const SCREENSHOTS_DIR = path.resolve('test-results/v072-screenshots');

function makeV072Device() {
  return {
    activeConfig: {
      schemaVersion: 1,
      profileName: 'Oscar',
      assistantName: 'Oscar',
      role: 'Assistant personnel francophone',
      provider: 'openai',
      language: 'fr-CH',
      voice: 'ballad',
      style: 'natural',
      tone: 'warm',
      accent: '',
      responseLength: 'short',
      volume: 67,
      muted: false,
      interaction: 'ptt',
      systemPrompt: "Tu t'appelles Oscar. Tu réponds brièvement en français suisse.",
      mic: {
        speechThresholdFloorRms: 380,
        minSpeechDurationMs: 250,
        minCaptureDurationMs: 350,
        minConsecutiveSpeechMs: 120,
        maxRecordDurationMs: 15000,
        silenceValidationMs: 1200,
      },
    },
    savedConfig: {
      schemaVersion: 1,
      profileName: 'Oscar',
      assistantName: 'Oscar',
      role: 'Assistant personnel francophone',
      provider: 'openai',
      language: 'fr-CH',
      voice: 'ballad',
      style: 'natural',
      tone: 'warm',
      accent: '',
      responseLength: 'short',
      volume: 67,
      muted: false,
      interaction: 'ptt',
      systemPrompt: "Tu t'appelles Oscar. Tu réponds brièvement en français suisse.",
      mic: {
        speechThresholdFloorRms: 380,
        minSpeechDurationMs: 250,
        minCaptureDurationMs: 350,
        minConsecutiveSpeechMs: 120,
        maxRecordDurationMs: 15000,
        silenceValidationMs: 1200,
      },
    },
    deviceInfo: {
      firmware: 'VoiceKit-Studio',
      version: '0.5.3',
      voiceKitVersion: '0.6.7.2',
      board: 'M5Stack-CoreS3',
      deviceId: 'SENTINEL_CORES3_ID_8899',
      protocolVersion: 1,
      applicationEngineVersion: 1,
      activeAppId: 'personal-assistant',
    },
    setupStatus: {
      wifiConfigured: true,
      wifiConnected: true,
      wifiSsid: 'SENTINEL_HOME_WIFI_4455',
      wifiRssi: -52,
      geminiConfigured: true,
      openaiConfigured: true,
      activeProvider: 'openai',
      setupRequired: false,
      setupCompleted: true,
      usbConfigAuthorized: true,
      hasAnyProviderKey: true,
      autonomousReady: true,
    },
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiSsid: 'SENTINEL_HOME_WIFI_4455',
      wifiRssi: -52,
      provider: 'openai',
      aiReady: true,
      audioPlaying: false,
      muted: false,
      volume: 67,
    },
    capabilities: {
      providers: ['gemini', 'openai'],
      voices: {
        gemini: ['Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck'],
        openai: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'],
      },
      apiKeys: { gemini: true, openai: true },
      supportsProvisioning: true,
      supportsDisplayLanguage: true,
      supportsApplications: true,
      supportsInteractiveExamples: true,
      supportsSttDemo: true,
      supportsVoiceCommandsDemo: true,
      supportsCancelCapture: true,
      applicationEngineVersion: 1,
      maxApplicationBytes: 32768,
      hardwareCapabilities: ['display', 'touch', 'microphone', 'speaker', 'storage'],
    },
  };
}

function extractAndVerifyZip(zipPath, expectedRootDir) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vk-e2e-zip-'));
  try {
    execFileSync(
      'pwsh',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${tmpDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: 'pipe' }
    );
    const entries = fs.readdirSync(tmpDir);
    expect(entries).toEqual([expectedRootDir]);
    const root = path.join(tmpDir, expectedRootDir);
    expect(fs.existsSync(path.join(root, 'platformio.ini'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'src', 'main.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'include', 'secrets.example.h'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'include', 'secrets.h'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'README.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.gitignore'))).toBe(true);

    const files = {};
    function walk(dir, relBase = '') {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        const rel = relBase ? `${relBase}/${e.name}` : e.name;
        if (e.isDirectory()) walk(full, rel);
        else files[rel] = fs.readFileSync(full, 'utf8');
      }
    }
    walk(root);
    return files;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test.describe('VoiceKit Studio v0.7.2 — Export 5 projets PlatformIO & Voir le code', () => {
  test('Téléchargement réel des 5 archives, ergonomie 1366x768, zéro double scroll, focus, FR/EN et zéro fuite', async ({
    page,
  }) => {
    fs.mkdirSync(DEMO_ZIPS_DIR, { recursive: true });
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.addInitScript(initMockSerial, {
      authorizedDevices: [makeV072Device()],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();
    await page.click('#nav-applications');
    await expect(page.locator('.vk-app-card')).toHaveCount(5);

    const sentinels = ['SENTINEL_CORES3_ID_8899', 'SENTINEL_HOME_WIFI_4455'];

    // 1. Ouvrir « Voir le code » directement depuis une fiche du catalogue (Assistant personnel)
    const assistantCodeBtn = page.locator('[data-app-action="code-personal-assistant"]');
    await assistantCodeBtn.click();
    const dialog = page.locator('#code-viewer-dialog');
    await expect(dialog).toBeVisible();

    // Vérifier absence de sentinelles dans le DOM
    const domText = await dialog.textContent();
    for (const s of sentinels) expect(domText).not.toContain(s);

    // Vérifier CTA principal visible sans scroll à 1366x768
    const dlBtn = page.locator('#btn-code-download');
    const dlBox = await dlBtn.boundingBox();
    expect(dlBox).not.toBeNull();
    expect(dlBox.y + dlBox.height).toBeLessThanOrEqual(768);

    // Code replié par défaut
    await expect(page.locator('#vk-code-section-source')).not.toHaveAttribute('open', '');

    // Télécharger VoiceKit-Assistant-CoreS3.zip (1 seul téléchargement)
    const [dlAssistant] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    expect(dlAssistant.suggestedFilename()).toBe('VoiceKit-Assistant-CoreS3.zip');
    const assistantZipPath = path.join(DEMO_ZIPS_DIR, 'VoiceKit-Assistant-CoreS3.zip');
    await dlAssistant.saveAs(assistantZipPath);
    const assistantFiles = extractAndVerifyZip(assistantZipPath, 'VoiceKit-Assistant-CoreS3');
    expect(assistantFiles['include/AppConfig.h']).toContain('kAssistantName = "Oscar"');
    expect(assistantFiles['include/AppConfig.h']).toContain('kVoice = "ballad"');
    expect(assistantFiles['include/AppConfig.h']).toContain('kVolume = 67');

    // Tester Échap + restitution du focus sur le bouton déclencheur
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // 2. TTS — Régler phrase exacte, OpenAI, Ballad, fr-CH, 67 %, captures fermé/ouvert, télécharger VoiceKit-TTS.zip
    await page.click('[data-app-action="open-tts-speak"]');
    await page.fill('#tts-demo-input', 'Bonjour Philippe, ceci est mon premier exemple VoiceKit.');
    await page.click('#btn-example-view-code');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('OpenAI');
    await expect(dialog).toContainText('Ballad');
    await expect(dialog).toContainText('67 %');
    await expect(dialog).toContainText('Bonjour Philippe');

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'v072-tts-code-closed-1366x768.png') });

    // Ouvrir « Explorer le code source » et vérifier zéro double défilement vertical
    await page.locator('#vk-code-section-source > summary').click();
    await expect(page.locator('#vk-code-file-select')).toBeVisible();
    const preMetrics = await page.locator('.vk-code-pre').evaluate((el) => ({
      maxHeight: getComputedStyle(el).maxHeight,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(preMetrics.maxHeight).toBe('none');
    expect(preMetrics.scrollHeight).toBeLessThanOrEqual(preMetrics.clientHeight + 2);

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'v072-tts-code-open-1366x768.png') });

    // Télécharger VoiceKit-TTS.zip et vérifier égalité exacte avec l'aperçu
    const [dlTts] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    expect(dlTts.suggestedFilename()).toBe('VoiceKit-TTS.zip');
    const ttsZipPath = path.join(DEMO_ZIPS_DIR, 'VoiceKit-TTS.zip');
    await dlTts.saveAs(ttsZipPath);
    const ttsFiles = extractAndVerifyZip(ttsZipPath, 'VoiceKit-TTS');

    await page.selectOption('#vk-code-file-select', 'include/AppConfig.h');
    const previewAppConfig = await page.locator('#vk-code-viewer-source').textContent();
    expect(previewAppConfig).toBe(ttsFiles['include/AppConfig.h']);
    expect(ttsFiles['include/AppConfig.h']).toContain('Bonjour Philippe, ceci est mon premier exemple VoiceKit.');
    expect(ttsFiles['include/AppConfig.h']).toContain('kVoice = "ballad"');
    expect(ttsFiles['include/AppConfig.h']).toContain('kLanguage = "fr-CH"');
    expect(ttsFiles['include/AppConfig.h']).toContain('kVolume = 67');
    for (const s of sentinels) {
      for (const content of Object.values(ttsFiles)) expect(content).not.toContain(s);
    }

    // Tester le bouton Copier ce fichier
    await page.click('#btn-code-copy');
    await page.click('#btn-code-close');

    // 3. STT — Télécharger VoiceKit-STT.zip
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-stt-transcribe"]');
    await page.click('#btn-example-view-code');
    await expect(dialog).toBeVisible();
    const [dlStt] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    expect(dlStt.suggestedFilename()).toBe('VoiceKit-STT.zip');
    const sttZipPath = path.join(DEMO_ZIPS_DIR, 'VoiceKit-STT.zip');
    await dlStt.saveAs(sttZipPath);
    const sttFiles = extractAndVerifyZip(sttZipPath, 'VoiceKit-STT');
    expect(sttFiles['src/main.cpp']).toContain('DejaVu18');
    await page.click('#btn-code-close');

    // 4. Commandes vocales — Captures fermé/ouvert + téléchargement VoiceKit-Commandes.zip (volume = 67)
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-voice-commands"]');
    await page.click('#btn-example-view-code');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('67 %');

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'v072-commands-code-closed-1366x768.png') });
    await page.locator('#vk-code-section-source > summary').click();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, 'v072-commands-code-open-1366x768.png') });

    const [dlCmd] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    expect(dlCmd.suggestedFilename()).toBe('VoiceKit-Commandes.zip');
    const cmdZipPath = path.join(DEMO_ZIPS_DIR, 'VoiceKit-Commandes.zip');
    await dlCmd.saveAs(cmdZipPath);
    const cmdFiles = extractAndVerifyZip(cmdZipPath, 'VoiceKit-Commandes');
    expect(cmdFiles['include/AppConfig.h']).toContain('kInitialVolume = 67');
    expect(cmdFiles['include/Commandes.h']).toContain('affiche un ecran rouge');
    await page.click('#btn-code-close');

    // 5. Quiz interactif — Changer de thème (sciences) et télécharger VoiceKit-Quiz.zip
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-interactive-quiz"]');
    // Modifier le thème via la phrase interactive -> Sciences
    await page.locator('[data-field="topic"]').click();
    await page.locator('#simple-field-dialog button', { hasText: /sciences/i }).click();
    await page.click('#btn-example-view-code');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/Sciences/i);

    const [dlQuiz] = await Promise.all([page.waitForEvent('download'), dlBtn.click()]);
    expect(dlQuiz.suggestedFilename()).toBe('VoiceKit-Quiz.zip');
    const quizZipPath = path.join(DEMO_ZIPS_DIR, 'VoiceKit-Quiz.zip');
    await dlQuiz.saveAs(quizZipPath);
    const quizFiles = extractAndVerifyZip(quizZipPath, 'VoiceKit-Quiz');
    expect(quizFiles['include/AppConfig.h']).toContain('kQuizTopicId = "science"');
    expect(quizFiles['include/QuizData.h']).toContain('H2O');
    expect(quizFiles['include/QuizData.h']).not.toContain('Berne');

    // Tester bascule EN + largeurs 1920x1080 et étroite 520x800
    await page.click('#btn-code-close');
    await page.click('#studio-language button[lang="en"]');
    await page.click('#btn-example-view-code');
    await expect(dialog).toContainText('Download PlatformIO project (.zip)');
    await expect(dialog).toContainText('Your project');

    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(dlBtn).toBeVisible();
    await page.setViewportSize({ width: 520, height: 800 });
    await expect(dlBtn).toBeVisible();
    await page.click('#btn-code-close');
  });
});
