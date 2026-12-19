import { expect, test } from '@playwright/test';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const initMockSerial = createMockSerialInitScript();

const OSCAR_PROFILE = {
  schemaVersion: 1,
  profileName: 'Oscar',
  assistantName: 'Oscar',
  role: 'Assistant personnel francophone',
  provider: 'openai',
  language: 'fr-CH',
  voice: 'echo',
  style: 'natural',
  tone: 'serious',
  accent: '',
  responseLength: 'short',
  volume: 81,
  muted: false,
  interaction: 'ptt',
  systemPrompt: "Tu t'appelles Oscar. Tu es sérieux et concis.",
  mic: {
    speechThresholdFloorRms: 380,
    minSpeechDurationMs: 250,
    minCaptureDurationMs: 350,
    minConsecutiveSpeechMs: 120,
    maxRecordDurationMs: 15000,
    silenceValidationMs: 1200,
  },
};

const V051_CAPABILITIES = {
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
  providers: {
    gemini: { available: true, model: 'models/gemini-2.5-flash-native-audio-latest' },
    openai: { available: true, model: 'gpt-realtime-2.1-mini' },
  },
};

function makeOscarDeviceSpec(overrides = {}) {
  return {
    activeConfig: OSCAR_PROFILE,
    savedConfig: OSCAR_PROFILE,
    deviceInfo: {
      version: '0.5.1',
      applicationEngineVersion: 1,
      activeAppId: 'personal-assistant',
    },
    capabilities: V051_CAPABILITIES,
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiConfigured: true,
      wifiSsid: 'Maison-24G',
      provider: 'openai',
      voice: 'echo',
      language: 'fr-CH',
      volume: 81,
      muted: false,
      model: 'gpt-realtime-2.1-mini',
      sessionState: 'PRET',
      interactionState: 'READY',
      geminiKeyAvailable: true,
      openaiKeyAvailable: true,
      micActive: false,
      audioPlaying: false,
    },
    ...overrides,
  };
}

async function openTtsDemo(page) {
  await page.goto('/');
  await expect(page.locator('#header-nav')).toBeVisible();
  await page.click('#nav-applications');
  await page.click('[data-app-action="open-tts-speak"]');
  await expect(page.locator('#tts-demo-input')).toBeVisible();
}

async function selectVoice(page, voiceLabel) {
  await page.locator('.vk-example-sentence .vk-field[data-field="voice"]').click();
  await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: new RegExp(voiceLabel, 'i') }).click();
}

test.describe('VoiceKit Studio v0.7.1.3 — Changer de voix et écouter en un seul clic', () => {
  test('Echo -> Ballad avec reconnexion de 3 s : 1 clic, « Préparation de la voix… », zéro alerte rouge, 1 lecture Ballad, retour auto', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          profileReconnectDelayMs: 3000,
          testVoiceBehavior: { type: 'normal', finishDelayMs: 120 },
        }),
      ],
    });

    await openTtsDemo(page);

    const phrase = 'Bonjour Philippe, voici un essai après le changement de voix.';
    await page.fill('#tts-demo-input', phrase);
    await selectVoice(page, 'Ballad');

    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    await listenBtn.click();

    // Préparation visible sans alerte rouge, Écouter désactivé, STOP utilisable
    await expect(statusBox).toContainText('Préparation de la voix…', { timeout: 2000 });
    await expect(statusBox).not.toHaveClass(/is-error/);
    await expect(listenBtn).toBeDisabled();
    await expect(stopBtn).toBeEnabled();
    await expect(page.locator('.vk-toast-error')).toHaveCount(0);

    // Après reconnexion (3 s) + lecture : retour automatique sans alerte rouge
    await expect(listenBtn).toBeEnabled({ timeout: 6000 });
    await expect(stopBtn).toBeDisabled();
    await expect(statusBox).toContainText('Lecture terminée');
    await expect(page.locator('.vk-toast-error')).toHaveCount(0);

    const played = await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances());
    expect(played).toHaveLength(1);
    expect(played[0].voice).toBe('ballad');
    expect(played[0].text).toBe(phrase);

    const cmds = await page.evaluate(() => window.__vkTestHarness.getCommands().map((c) => c.cmd));
    expect(cmds.filter((c) => c === 'apply_config')).toHaveLength(1);
    expect(cmds.filter((c) => c === 'test_voice')).toHaveLength(1);
    expect(cmds).not.toContain('save_config');
    expect(pageErrors).toEqual([]);
  });

  test('Cycle Echo -> Ballad -> Echo -> Ballad avec ancien état READY puis AI_CONNECTING, et retour Oscar intact', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          profileReconnectDelayMs: 650,
          staleReadyBeforeConnectingMs: 120,
          testVoiceBehavior: { type: 'normal', finishDelayMs: 90 },
        }),
      ],
    });

    await openTtsDemo(page);

    const phrase = 'Bonjour Philippe, voici un essai après le changement de voix.';
    await page.fill('#tts-demo-input', phrase);

    const listenBtn = page.locator('#btn-tts-listen');
    const statusBox = page.locator('#tts-demo-status');

    // 1. Echo -> Ballad
    await selectVoice(page, 'Ballad');
    await listenBtn.click();
    await expect(statusBox).toContainText('Préparation de la voix…');
    await expect(listenBtn).toBeEnabled({ timeout: 4000 });
    await expect(statusBox).toContainText('Lecture terminée');

    // 2. Ballad -> Echo (doit bien réappliquer Echo malgré le profil permanent Oscar = Echo)
    await selectVoice(page, 'Echo');
    await listenBtn.click();
    await expect(statusBox).toContainText('Préparation de la voix…');
    await expect(listenBtn).toBeEnabled({ timeout: 4000 });
    await expect(statusBox).toContainText('Lecture terminée');

    // 3. Echo -> Ballad
    await selectVoice(page, 'Ballad');
    await listenBtn.click();
    await expect(statusBox).toContainText('Préparation de la voix…');
    await expect(listenBtn).toBeEnabled({ timeout: 4000 });
    await expect(statusBox).toContainText('Lecture terminée');

    const played = await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances());
    expect(played.map((p) => p.voice)).toEqual(['ballad', 'echo', 'ballad']);
    expect(page.locator('.vk-toast-error')).toHaveCount(0);

    // Retour à Mon assistant : profil Oscar intact et zéro save_config
    await page.click('#btn-example-back');
    await page.click('#nav-assistant');
    await expect(page.locator('#studio-phrase')).toContainText('Oscar');
    await expect(page.locator('#studio-phrase')).toContainText('OpenAI');
    await expect(page.locator('#studio-phrase')).toContainText('Echo');
    await expect(page.locator('#studio-phrase')).toContainText('français (Suisse)');
    await expect(page.locator('#studio-phrase')).toContainText('81 %');

    const cmds = await page.evaluate(() => window.__vkTestHarness.getCommands().map((c) => c.cmd));
    expect(cmds).not.toContain('save_config');
    expect(pageErrors).toEqual([]);
  });

  test('RECONNECTING puis prêt et variante SESSION_NOT_READY en contexte transitoire : relance bornée, 1 phrase audible', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          profileReconnectDelayMs: 300,
          testVoiceBehavior: { type: 'normal', finishDelayMs: 80 },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const statusBox = page.locator('#tts-demo-status');

    // 1. Refus RECONNECTING une fois après changement de voix -> relance automatique sans toast rouge
    await page.evaluate(() => {
      window.__vkTestHarness.setFailCommand('test_voice', {
        once: true,
        error: 'RECONNECTING',
        message: 'Reconnexion de la session IA en cours, veuillez patienter.',
      });
    });
    await selectVoice(page, 'Ballad');
    await listenBtn.click();

    await expect(listenBtn).toBeEnabled({ timeout: 5000 });
    await expect(statusBox).toContainText('Lecture terminée');
    await expect(page.locator('.vk-toast-error')).toHaveCount(0);

    // 2. Refus SESSION_NOT_READY en contexte transitoire (changement de voix) -> relance automatique
    await page.evaluate(() => {
      window.__vkTestHarness.setFailCommand('test_voice', {
        once: true,
        error: 'SESSION_NOT_READY',
        message: 'Session IA non prete (CONNEXION_SERVICE).',
      });
    });
    await selectVoice(page, 'Echo');
    await listenBtn.click();

    await expect(listenBtn).toBeEnabled({ timeout: 5000 });
    await expect(statusBox).toContainText('Lecture terminée');
    await expect(page.locator('.vk-toast-error')).toHaveCount(0);

    const played = await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances());
    expect(played.map((p) => p.voice)).toEqual(['ballad', 'echo']);
    expect(pageErrors).toEqual([]);
  });

  test('STOP pendant la reconnexion puis sortie pendant attente : aucun départ différé', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          profileReconnectDelayMs: 1200,
          testVoiceBehavior: { type: 'normal', finishDelayMs: 80 },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    // 1. STOP pendant la reconnexion
    await selectVoice(page, 'Ballad');
    await listenBtn.click();
    await expect(statusBox).toContainText('Préparation de la voix…');
    await expect(stopBtn).toBeEnabled();
    await stopBtn.click();

    await expect(statusBox).toContainText('Lecture interrompue');
    await expect(listenBtn).toBeEnabled();

    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances().length)).toBe(0);

    // 2. Sortie de la fiche pendant la reconnexion
    await selectVoice(page, 'Ash');
    await listenBtn.click();
    await expect(statusBox).toContainText('Préparation de la voix…');
    await page.click('#btn-example-back');

    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances().length)).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  test('Session jamais prête (horloge simulée 15 s), clé absente et Wi-Fi coupé : sortie propre et récupération', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          profileReconnectNeverReady: true,
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const statusBox = page.locator('#tts-demo-status');

    // 1. Clé absente -> erreur immédiate sans attente
    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('status_changed', { openaiKeyAvailable: false });
    });
    await listenBtn.click();
    await expect(statusBox).toContainText('clé API');
    await expect(listenBtn).toBeEnabled();

    // 2. Wi-Fi coupé -> erreur immédiate sans attente
    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('status_changed', {
        openaiKeyAvailable: true,
        wifiConnected: false,
      });
    });
    await listenBtn.click();
    await expect(statusBox).toContainText('Wi-Fi');
    await expect(listenBtn).toBeEnabled();

    // Rétablir Wi-Fi + clé
    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('status_changed', {
        openaiKeyAvailable: true,
        wifiConnected: true,
        state: 'READY',
        sessionState: 'PRET',
      });
    });

    // 3. Session jamais prête : utiliser horloge simulée pour valider le budget de 15 s rapidement
    await page.clock.install();
    await selectVoice(page, 'Ballad');
    await listenBtn.click();
    await page.clock.runFor(500);
    await expect(statusBox).toContainText('Préparation de la voix…');

    await page.clock.runFor(16000);
    await expect(statusBox).toContainText('session vocale', { timeout: 3000 });
    await expect(listenBtn).toBeEnabled();

    expect(await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances().length)).toBe(0);
    expect(pageErrors).toEqual([]);
  });

  test('Volume seul (81 -> 67 %) sans reconnexion forcée, et langue EN (« Preparing voice… »)', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          profileReconnectDelayMs: 900,
          testVoiceBehavior: { type: 'normal', finishDelayMs: 80 },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const statusBox = page.locator('#tts-demo-status');

    // Changer uniquement le volume (81 -> 67 %) : ne doit PAS déclencher de reconnexion
    await page.locator('.vk-example-sentence .vk-field[data-field="volume"]').click();
    const dialog = page.locator('#simple-field-dialog');
    const slider = dialog.locator('input.vk-range-input[type="range"]');
    await slider.fill('67');
    await slider.dispatchEvent('input');
    await dialog.locator('button[type="submit"]').click();

    await listenBtn.click();
    await expect(listenBtn).toBeEnabled({ timeout: 2000 });
    await expect(statusBox).toContainText('Lecture terminée');

    const played1 = await page.evaluate(() => window.__vkTestHarness.getPlayedUtterances());
    expect(played1).toHaveLength(1);
    expect(played1[0].volume).toBe(67);

    // Basculer en anglais et vérifier « Preparing voice… » lors d'un changement de voix
    await page.click('#studio-language button[lang="en"]');
    await expect(listenBtn).toHaveText('Listen');
    // Laisser la synchronisation de langue de l'interface (configSync) se stabiliser avant le test TTS EN
    await page.waitForTimeout(1600);
    await selectVoice(page, 'Ballad');
    await listenBtn.click();
    await expect(statusBox).toContainText('Preparing voice…', { timeout: 2000 });
    await expect(listenBtn).toBeEnabled({ timeout: 4000 });
    await expect(statusBox).toContainText('Playback finished');

    expect(pageErrors).toEqual([]);
  });
});
