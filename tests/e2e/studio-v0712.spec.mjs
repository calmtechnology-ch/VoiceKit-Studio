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
      model: 'gpt-realtime-2.1-mini',
      sessionState: 'CONNECTED',
      geminiKeyAvailable: true,
      openaiKeyAvailable: true,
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

test.describe('VoiceKit Studio v0.7.1.2 — Fin de lecture TTS et récupération', () => {
  test('Trois phrases de suite : 3 cycles complets sans STOP, 3 test_voice, zéro get_status de secours', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [makeOscarDeviceSpec()],
    });

    await openTtsDemo(page);

    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    const phrase = 'Bonjour Philippe, le CoreS3 termine cette phrase et je peux relancer la lecture.';
    await page.fill('#tts-demo-input', phrase);

    const statusCountBefore = await page.evaluate(
      () => window.__vkTestHarness.getCommands().filter((c) => c.cmd === 'get_status').length
    );

    for (let i = 1; i <= 3; i += 1) {
      await expect(listenBtn).toBeEnabled();
      await expect(stopBtn).toBeDisabled();
      await listenBtn.click();

      // Fin normale sur audio_finished sans clic sur STOP
      await expect(listenBtn).toBeEnabled({ timeout: 2000 });
      await expect(stopBtn).toBeDisabled();
      await expect(statusBox).toContainText('Lecture terminée');
      await expect(page.locator('#tts-demo-input')).toHaveValue(phrase);
    }

    const commands = await page.evaluate(() => window.__vkTestHarness.getCommands().map((c) => c.cmd));
    expect(commands.filter((c) => c === 'test_voice')).toHaveLength(3);
    expect(commands.filter((c) => c === 'stop')).toHaveLength(0);
    expect(commands.filter((c) => c === 'get_status')).toHaveLength(statusCountBefore);
    expect(commands).not.toContain('save_config');
    expect(pageErrors).toEqual([]);
  });

  test('Fin avec ancien audioPlaying=true : audio_finished libère immédiatement Écouter sans rafraîchissement manuel', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          testVoiceBehavior: { type: 'no_status_after_finish', finishDelayMs: 80 },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    const statusCountBefore = await page.evaluate(
      () => window.__vkTestHarness.getCommands().filter((c) => c.cmd === 'get_status').length
    );

    await listenBtn.click();

    await expect(listenBtn).toBeEnabled({ timeout: 2000 });
    await expect(stopBtn).toBeDisabled();
    await expect(statusBox).toContainText('Lecture terminée');

    const statusCountAfter = await page.evaluate(
      () => window.__vkTestHarness.getCommands().filter((c) => c.cmd === 'get_status').length
    );
    expect(statusCountAfter).toBe(statusCountBefore);
    expect(pageErrors).toEqual([]);
  });

  test('Ordre inversé (événements avant réponse positive tardive) et fin sans début', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          testVoiceBehavior: { type: 'events_before_ok', finishDelayMs: 40, okDelayMs: 120 },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    // 1. audio_started + audio_finished arrivent avant la réponse OK tardive de test_voice
    await listenBtn.click();
    await expect(listenBtn).toBeEnabled({ timeout: 2000 });
    await expect(statusBox).toContainText('Lecture terminée');

    // Attendre que la réponse tardive de test_voice arrive : ne doit PAS repasser en speaking
    await page.waitForTimeout(250);
    await expect(listenBtn).toBeEnabled();
    await expect(stopBtn).toBeDisabled();
    await expect(statusBox).toContainText('Lecture terminée');

    // 2. Fin sans audio_started préalable
    await page.evaluate(() => {
      window.__vkTestHarness.setTestVoiceBehavior({ type: 'finish_without_start', finishDelayMs: 50 });
    });
    await listenBtn.click();
    await expect(listenBtn).toBeEnabled({ timeout: 2000 });
    await expect(stopBtn).toBeDisabled();
    await expect(statusBox).toContainText('Lecture terminée');

    expect(pageErrors).toEqual([]);
  });

  test('STOP pendant la préparation puis pendant la parole : aucun départ tardif, reprise fonctionnelle', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          commandDelays: { apply_config: 350 },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    // 1. STOP pendant la préparation (apply_config retardé après changement de voix)
    await page.locator('.vk-example-sentence .vk-field[data-field="voice"]').click();
    await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: /ballad/i }).click();
    await listenBtn.click();
    await expect(statusBox).toContainText('Application des paramètres');
    await expect(stopBtn).toBeEnabled();
    await stopBtn.click();

    await expect(statusBox).toContainText('Lecture interrompue');
    await expect(listenBtn).toBeEnabled();

    // Attendre au-delà du délai apply_config : aucun test_voice ne doit partir !
    await page.waitForTimeout(500);
    const cmdsAfterPrepStop = await page.evaluate(() =>
      window.__vkTestHarness.getCommands().map((c) => c.cmd)
    );
    expect(cmdsAfterPrepStop.filter((c) => c === 'test_voice')).toHaveLength(0);

    // 2. STOP pendant la parole (lecture qui dure)
    await page.evaluate(() => {
      window.__vkTestHarness.setCommandDelay('apply_config', 0);
      window.__vkTestHarness.setTestVoiceBehavior({ type: 'hang_after_start' });
    });

    await listenBtn.click();
    await expect(statusBox).toContainText('Lecture vocale en cours');
    await expect(stopBtn).toBeEnabled();
    await stopBtn.click();

    await expect(statusBox).toContainText('Lecture interrompue');
    await expect(listenBtn).toBeEnabled();
    await expect(stopBtn).toBeDisabled();

    // 3. Reprise normale immédiatement après STOP
    await page.evaluate(() => {
      window.__vkTestHarness.setTestVoiceBehavior({ type: 'normal', finishDelayMs: 100 });
    });

    await listenBtn.click();
    await expect(listenBtn).toBeEnabled({ timeout: 2000 });
    await expect(stopBtn).toBeDisabled();
    await expect(statusBox).toContainText('Lecture terminée');

    const finalCmds = await page.evaluate(() =>
      window.__vkTestHarness.getCommands().map((c) => c.cmd)
    );
    expect(finalCmds.filter((c) => c === 'test_voice')).toHaveLength(2);
    expect(pageErrors).toEqual([]);
  });

  test('Fin perdue : get_status frais inactif débloque après début réel ; un faux initial ne termine pas une attente', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          testVoiceBehavior: { type: 'no_start_events' },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    // 1. Démarrage non encore reçu : status_changed(audioPlaying: false) ne doit PAS conclure done
    await listenBtn.click();
    await expect(statusBox).toContainText('Démarrage de la lecture vocale');
    await expect(listenBtn).toBeDisabled();

    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('status_changed', { state: 'READY', audioPlaying: false });
    });
    await page.waitForTimeout(150);
    await expect(statusBox).toContainText('Démarrage de la lecture vocale');
    await expect(listenBtn).toBeDisabled();

    // STOP pour passer au scénario fin perdue
    await stopBtn.click();
    await expect(listenBtn).toBeEnabled();

    // 2. Fin perdue après début réel confirmé : get_status frais avec audioPlaying=false débloque
    await page.evaluate(() => {
      window.__vkTestHarness.setTestVoiceBehavior({ type: 'hang_after_start' });
    });
    await listenBtn.click();
    await expect(statusBox).toContainText('Lecture vocale en cours');

    // Simuler que le haut-parleur a terminé sur le CoreS3 sans qu'audio_finished n'ait été reçu
    await page.evaluate(() => {
      window.__vkTestHarness.setDeviceStatus({ state: 'READY', audioPlaying: false });
    });

    // Le secours get_status (à ~4 s) doit débloquer automatiquement
    await expect(listenBtn).toBeEnabled({ timeout: 7000 });
    await expect(stopBtn).toBeDisabled();
    await expect(statusBox).toContainText('Lecture terminée');

    expect(pageErrors).toEqual([]);
  });

  test('Lecture longue maintenue et panne de communication : sortie contrôlée sans fausse réussite', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          testVoiceBehavior: { type: 'hang_after_start' },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const stopBtn = page.locator('#btn-tts-stop');
    const statusBox = page.locator('#tts-demo-status');

    // 1. Refus explicite de test_voice -> erreur affichée, jamais fausse réussite
    await page.evaluate(() => {
      window.__vkTestHarness.setFailCommand('test_voice', {
        once: true,
        error: 'SESSION_NOT_READY',
        message: 'Session IA non prête.',
      });
    });
    await listenBtn.click();
    await expect(statusBox).toContainText('Session IA non prête');
    await expect(listenBtn).toBeEnabled();

    // 2. Lecture longue confirmée active (audioPlaying=true) -> reste en speaking après le premier sondage
    await listenBtn.click();
    await expect(statusBox).toContainText('Lecture vocale en cours');
    await page.waitForTimeout(4500);
    await expect(statusBox).toContainText('Lecture vocale en cours');
    await expect(listenBtn).toBeDisabled();

    // 3. Panne de communication (get_status refusé) -> sortie contrôlée en état indéterminé, STOP et Écouter actifs
    await page.evaluate(() => {
      window.__vkTestHarness.setFailCommand('get_status', {
        error: 'TRANSPORT_ERROR',
        message: 'Pas de réponse',
      });
    });

    await expect(statusBox).toContainText('Impossible de confirmer la fin de lecture', { timeout: 8000 });
    await expect(listenBtn).toBeEnabled();
    await expect(stopBtn).toBeEnabled();

    expect(pageErrors).toEqual([]);
  });

  test('Sortie, reconnexion et isolation : aucun timer résiduel, événements tiers ignorés et profil Oscar intact', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          testVoiceBehavior: { type: 'hang_after_start' },
        }),
      ],
    });

    await openTtsDemo(page);
    const listenBtn = page.locator('#btn-tts-listen');
    const statusBox = page.locator('#tts-demo-status');

    // 1. Événements audio_started / audio_finished sans essai TTS en cours : ne doivent pas attribuer la lecture à la démo
    await page.evaluate(() => {
      window.__vkTestHarness.emitEvent('audio_started', {});
      window.__vkTestHarness.emitEvent('audio_finished', {});
    });
    await expect(statusBox).toContainText('Prêt à prononcer');

    // 2. Lancer une lecture puis quitter la fiche en cours de lecture
    await listenBtn.click();
    await expect(statusBox).toContainText('Lecture vocale en cours');
    await page.click('#btn-example-back');

    // Vérifier retour vers Mon assistant avec profil Oscar intact et zéro save_config
    await page.click('#nav-assistant');
    await expect(page.locator('#studio-phrase')).toContainText('Oscar');
    await expect(page.locator('#studio-phrase')).toContainText('OpenAI');
    await expect(page.locator('#studio-phrase')).toContainText('Echo');
    await expect(page.locator('#studio-phrase')).toContainText('français (Suisse)');
    await expect(page.locator('#studio-phrase')).toContainText('81 %');

    // 3. Déconnexion puis reconnexion USB, retour dans TTS : aucun reliquat et lecture normale OK
    await page.evaluate(() => {
      window.__vkTestHarness.simulateUnplug();
    });
    await expect(page.locator('#view-home')).toBeVisible({ timeout: 5000 });

    await page.evaluate(() => {
      window.__vkTestHarness.simulatePlug({
        activeConfig: {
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
        },
        deviceInfo: {
          version: '0.5.1',
          applicationEngineVersion: 1,
          activeAppId: 'personal-assistant',
        },
        capabilities: {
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
        },
        deviceStatus: {
          state: 'READY',
          wifiConnected: true,
          wifiConfigured: true,
          wifiSsid: 'Maison-24G',
          provider: 'openai',
          voice: 'echo',
          model: 'gpt-realtime-2.1-mini',
          sessionState: 'CONNECTED',
          geminiKeyAvailable: true,
          openaiKeyAvailable: true,
          audioPlaying: false,
        },
        testVoiceBehavior: { type: 'normal', finishDelayMs: 90 },
      });
    });

    await expect(page.locator('#header-nav')).toBeVisible({ timeout: 5000 });
    await page.click('#nav-applications');
    await page.click('[data-app-action="open-tts-speak"]');
    await expect(listenBtn).toBeEnabled();

    await listenBtn.click();
    await expect(listenBtn).toBeEnabled({ timeout: 2000 });
    await expect(statusBox).toContainText('Lecture terminée');

    const allCmds = await page.evaluate(() =>
      window.__vkTestHarness.getAllCommands().map((c) => c.cmd)
    );
    expect(allCmds).not.toContain('save_config');
    expect(pageErrors).toEqual([]);
  });
});
