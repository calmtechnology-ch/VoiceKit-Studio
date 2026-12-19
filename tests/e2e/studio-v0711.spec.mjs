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
    },
    ...overrides,
  };
}

test.describe('VoiceKit Studio v0.7.1.1 — Non-régression éditeurs Applications', () => {
  test('TTS : Voix, Langue, Fournisseur OpenAI↔Gemini, Volume exact (81→67), Voir le code, zéro écriture NVS et intégrité Oscar', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [makeOscarDeviceSpec()],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();
    await expect(page.locator('#vk-footer-edition')).toContainText('v0.7.2');
    await expect(page.locator('#studio-phrase')).toContainText('Oscar');
    await expect(page.locator('#studio-phrase')).toContainText('81 %');

    await page.click('#nav-applications');
    await page.click('[data-app-action="open-tts-speak"]');
    await expect(page.locator('#tts-demo-input')).toBeVisible();

    const customTtsText = 'Bonjour depuis le test v0.7.1.1 !';
    await page.fill('#tts-demo-input', customTtsText);

    const dialog = page.locator('#simple-field-dialog');

    // 1. BUG-01 — Voix : options OpenAI, Echo sélectionnée, capture, changement, réouverture, annulation
    await page.click('.vk-example-sentence .vk-field[data-field="voice"]');
    await expect(dialog).toBeVisible();
    const voiceOptions = dialog.locator('.vk-dialog-option');
    expect(await voiceOptions.count()).toBeGreaterThanOrEqual(4);
    await expect(dialog.locator('.vk-dialog-option[aria-pressed="true"]')).toContainText(/echo/i);
    await page.screenshot({ path: 'tests/e2e/screenshots/v0711-tts-voice.png' });

    // Sélectionner Coral et vérifier la persistance temporaire à la réouverture
    await dialog.locator('.vk-dialog-option', { hasText: /coral/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="voice"]')).toContainText(/coral/i);

    await page.click('.vk-example-sentence .vk-field[data-field="voice"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.vk-dialog-option[aria-pressed="true"]')).toContainText(/coral/i);
    // Annuler avec Échap ne modifie rien
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="voice"]')).toContainText(/coral/i);

    // 2. BUG-02 — Langue : langues prises en charge avec fr-CH sélectionnée, capture, changement, réouverture
    await page.click('.vk-example-sentence .vk-field[data-field="language"]');
    await expect(dialog).toBeVisible();
    expect(await dialog.locator('.vk-dialog-option').count()).toBeGreaterThanOrEqual(7);
    await expect(dialog.locator('.vk-dialog-option[aria-pressed="true"]')).toContainText(/français \(Suisse\)/i);
    await page.screenshot({ path: 'tests/e2e/screenshots/v0711-tts-language.png' });

    await dialog.locator('.vk-dialog-option', { hasText: /italien/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="language"]')).toContainText(/italien/i);

    await page.click('.vk-example-sentence .vk-field[data-field="language"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.vk-dialog-option[aria-pressed="true"]')).toContainText(/italien/i);
    await dialog.locator('.vk-dialog-cancel').click();
    await expect(dialog).toBeHidden();

    // 3. Changement de fournisseur OpenAI -> Gemini -> OpenAI et compatibilité des voix
    await page.click('.vk-example-sentence .vk-field[data-field="provider"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: 'Gemini' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="provider"]')).toHaveText('Gemini');
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="voice"]')).toContainText(/Kore|Aoede|Leda|Puck|Zephyr/i);

    await page.click('.vk-example-sentence .vk-field[data-field="voice"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.vk-dialog-option', { hasText: /Kore/i })).toBeVisible();
    await dialog.locator('.vk-dialog-cancel').click();

    // Retour vers OpenAI
    await page.click('.vk-example-sentence .vk-field[data-field="provider"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: 'OpenAI' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="provider"]')).toHaveText('OpenAI');
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="voice"]')).toContainText(/alloy|ash|coral|echo|sage/i);

    // 4. BUG-03 — Volume : 81 % exact, capture, validation sans mouvement, passage à 67, annulation après déplacement, bornes
    await page.click('.vk-example-sentence .vk-field[data-field="volume"]');
    await expect(dialog).toBeVisible();
    const readout = dialog.locator('.vk-range-readout');
    const rangeInput = dialog.locator('input.vk-range-input[type="range"]');
    await expect(readout).toHaveText('81 %');
    await expect(rangeInput).toHaveValue('81');
    await expect(rangeInput).toHaveAttribute('min', '10');
    await expect(rangeInput).toHaveAttribute('max', '100');
    await expect(rangeInput).toHaveAttribute('step', '1');
    const volText = await dialog.textContent();
    expect(volText).not.toContain('undefined');
    expect(volText).not.toContain('NaN');
    await page.screenshot({ path: 'tests/e2e/screenshots/v0711-tts-volume.png' });

    // Valider sans mouvement et rouvrir -> toujours 81
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="volume"]')).toHaveText('81 %');

    await page.click('.vk-example-sentence .vk-field[data-field="volume"]');
    await expect(readout).toHaveText('81 %');
    await expect(rangeInput).toHaveValue('81');

    // Passer à 67, vérifier affichage en direct puis valider
    await rangeInput.fill('67');
    await rangeInput.dispatchEvent('input');
    await expect(readout).toHaveText('67 %');
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="volume"]')).toHaveText('67 %');

    // Rouvrir, vérifier 67, déplacer vers 42 puis annuler -> reste à 67
    await page.click('.vk-example-sentence .vk-field[data-field="volume"]');
    await expect(readout).toHaveText('67 %');
    await expect(rangeInput).toHaveValue('67');
    await rangeInput.fill('42');
    await rangeInput.dispatchEvent('input');
    await expect(readout).toHaveText('42 %');
    await dialog.locator('.vk-dialog-cancel').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="volume"]')).toHaveText('67 %');

    // 5. Le texte TTS survit aux éditions et Voir le code reflète les choix validés
    await expect(page.locator('#tts-demo-input')).toHaveValue(customTtsText);
    await page.click('#btn-example-view-code');
    await expect(page.locator('#code-viewer-dialog')).toBeVisible();
    await page.locator('#vk-code-section-source > summary').click();
    await page.selectOption('#vk-code-file-select', 'include/AppConfig.h');
    const codeText = await page.locator('#vk-code-viewer-source').textContent();
    expect(codeText).toContain(customTtsText);
    expect(codeText).toContain('67');
    expect(codeText).toContain('it-IT');
    await page.click('#btn-code-close');

    // 6. Retour vers Mon assistant : zéro save_config, profil Oscar intact
    await page.click('#btn-example-back');
    await page.click('#nav-assistant');
    await expect(page.locator('#studio-phrase')).toContainText('Oscar');
    await expect(page.locator('#studio-phrase')).toContainText('OpenAI');
    await expect(page.locator('#studio-phrase')).toContainText('français (Suisse)');
    await expect(page.locator('#studio-phrase')).toContainText('Echo');
    await expect(page.locator('#studio-phrase')).toContainText('81 %');

    const commands = await page.evaluate(() => window.__vkTestHarness.getCommands().map((c) => c.cmd));
    expect(commands).not.toContain('save_config');
    expect(pageErrors).toEqual([]);
  });

  test('TTS : catalogue USB indisponible utilise le catalogue de référence sans fenêtre vide', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        makeOscarDeviceSpec({
          voicesCatalog: {},
          deviceStatus: {
            state: 'READY',
            wifiConnected: true,
            wifiConfigured: true,
            wifiSsid: 'Maison-24G',
            provider: 'openai',
            voice: 'echo',
            model: 'gpt-realtime-2.1-mini',
            sessionState: 'CONNECTED',
            geminiKeyAvailable: false,
            openaiKeyAvailable: true,
          },
        }),
      ],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();
    await page.click('#nav-applications');
    await page.click('[data-app-action="open-tts-speak"]');

    const dialog = page.locator('#simple-field-dialog');
    await page.click('.vk-example-sentence .vk-field[data-field="voice"]');
    await expect(dialog).toBeVisible();
    expect(await dialog.locator('.vk-dialog-option').count()).toBeGreaterThanOrEqual(5);
    await expect(dialog.locator('.vk-dialog-option[aria-pressed="true"]')).toContainText(/echo/i);
    await dialog.locator('.vk-dialog-cancel').click();
    expect(pageErrors).toEqual([]);
  });

  test('STT et Quiz (dont booléens à false) + parcours FR et EN sans perte de connexion', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(initMockSerial, {
      authorizedDevices: [makeOscarDeviceSpec()],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();
    await page.click('#nav-applications');

    const dialog = page.locator('#simple-field-dialog');

    // --- STT (FR) ---
    await page.click('[data-app-action="open-stt-transcribe"]');
    await expect(page.locator('#btn-stt-speak')).toBeVisible();

    // Langue STT : fr-CH présente et sélectionnée, changement vers de-DE
    await page.click('.vk-example-sentence .vk-field[data-field="language"]');
    await expect(dialog).toBeVisible();
    expect(await dialog.locator('.vk-dialog-option').count()).toBeGreaterThanOrEqual(7);
    await expect(dialog.locator('.vk-dialog-option[aria-pressed="true"]')).toContainText(/français \(Suisse\)/i);
    await dialog.locator('.vk-dialog-option', { hasText: /allemand/i }).click();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="language"]')).toContainText(/allemand/i);

    // Fournisseur STT : OpenAI -> Gemini
    await page.click('.vk-example-sentence .vk-field[data-field="provider"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: 'Gemini' }).click();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="provider"]')).toHaveText('Gemini');

    // Durée maximale STT : 5, 10, 15, 20, 30 secondes
    await page.click('.vk-example-sentence .vk-field[data-field="maxDurationSec"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.vk-dialog-option')).toHaveCount(5);
    await dialog.locator('.vk-dialog-option', { hasText: '20 secondes' }).click();
    await expect(page.locator('.vk-example-sentence .vk-field[data-field="maxDurationSec"]')).toContainText('20');

    // --- Quiz (FR) ---
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-interactive-quiz"]');
    await expect(page.locator('#quiz-interactive-sentences')).toBeVisible();

    // 1. Thème
    await page.click('#quiz-interactive-sentences .vk-field[data-field="topic"]');
    await expect(dialog).toBeVisible();
    expect(await dialog.locator('.vk-dialog-option').count()).toBe(3);
    await dialog.locator('.vk-dialog-option', { hasText: /Science/i }).click();
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="topic"]')).toContainText(/Science/i);

    // 2. Nombre de questions
    await page.click('#quiz-interactive-sentences .vk-field[data-field="questionCount"]');
    await expect(dialog).toBeVisible();
    expect(await dialog.locator('.vk-dialog-option').count()).toBeGreaterThanOrEqual(5);
    await dialog.locator('.vk-dialog-option', { hasText: /^3 questions$/ }).click();
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="questionCount"]')).toHaveText('3');

    // 3. Langue du quiz (choix manuel)
    await page.click('#quiz-interactive-sentences .vk-field[data-field="language"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: /anglais/i }).click();
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="language"]')).toContainText(/anglais/i);

    // 4. Lecture vocale -> false (désactivée)
    await page.click('#quiz-interactive-sentences .vk-field[data-field="voiceEnabled"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: /désactivée/i }).click();
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="voiceEnabled"]')).toContainText(/désactivée/i);

    // 5. Correction -> à la fin du quiz
    await page.click('#quiz-interactive-sentences .vk-field[data-field="feedback"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: /à la fin/i }).click();
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="feedback"]')).toContainText(/à la fin/i);

    // 6. Ordre des questions -> false (séquentiel)
    await page.click('#quiz-interactive-sentences .vk-field[data-field="randomOrder"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('.vk-dialog-option', { hasText: /séquentiel/i }).click();
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="randomOrder"]')).toContainText(/séquentiel/i);

    // --- Bascule EN sans perte de connexion ---
    await page.click('#studio-language button[lang="en"]');
    await expect(page.locator('#status-usb')).toHaveAttribute('data-tone', 'good');
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="voiceEnabled"]')).toContainText(/disabled/i);
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="randomOrder"]')).toContainText(/sequential/i);
    await expect(page.locator('#quiz-interactive-sentences .vk-field[data-field="language"]')).toContainText(/English/i);

    // Vérifier TTS en EN
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-tts-speak"]');
    await page.click('.vk-example-sentence .vk-field[data-field="language"]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.vk-dialog-option', { hasText: 'French (Switzerland)' })).toBeVisible();
    await dialog.locator('.vk-dialog-cancel').click();

    const commands = await page.evaluate(() => window.__vkTestHarness.getCommands().map((c) => c.cmd));
    expect(commands).not.toContain('save_config');
    expect(pageErrors).toEqual([]);
  });
});
