import { expect, test } from '@playwright/test';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const initMockSerial = createMockSerialInitScript();

test.describe('VoiceKit Studio v0.7.1 — Interactive Examples', () => {
  test('Ordre des onglets, catalogue 5 apps, TTS, STT, Commandes vocales, Voir le code et FR/EN', async ({ page }) => {
    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        {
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
          },
        },
      ],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();

    // 1. Ordre obligatoire des onglets : Mon assistant | Applications | Mon CoreS3
    const navButtons = page.locator('#header-nav > button');
    await expect(navButtons).toHaveCount(3);
    await expect(navButtons.nth(0)).toHaveAttribute('id', 'nav-assistant');
    await expect(navButtons.nth(1)).toHaveAttribute('id', 'nav-applications');
    await expect(navButtons.nth(2)).toHaveAttribute('id', 'nav-device');

    // 2. Ouvrir Applications et vérifier les 5 cartes
    await page.click('#nav-applications');
    await expect(page.locator('.vk-app-card')).toHaveCount(5);

    // 3. Ouvrir Application 1 — Faire parler le CoreS3 (TTS)
    await page.click('[data-app-action="open-tts-speak"]');
    await expect(page.locator('#tts-demo-input')).toBeVisible();
    await page.fill('#tts-demo-input', 'Bonjour CoreS3 v0.7.1 !');

    // 4. Ouvrir Voir le code et vérifier le résumé + le code replié par défaut + reflet du texte
    await page.click('#btn-example-view-code');
    await expect(page.locator('#code-viewer-dialog')).toBeVisible();
    await expect(page.locator('#code-viewer-dialog')).toContainText('Bonjour CoreS3 v0.7.1 !');
    await expect(page.locator('#btn-code-download')).toBeVisible();
    await expect(page.locator('#vk-code-section-source')).not.toHaveAttribute('open', '');
    await page.locator('#vk-code-section-source > summary').click();
    await expect(page.locator('#btn-code-copy')).toBeVisible();
    const mainCodeText = await page.locator('#vk-code-viewer-source').textContent();
    expect(mainCodeText).toContain('#include <VoiceKit.h>');
    expect(mainCodeText).toContain('secrets.example.h');
    await page.selectOption('#vk-code-file-select', 'include/AppConfig.h');
    const cfgCodeText = await page.locator('#vk-code-viewer-source').textContent();
    expect(cfgCodeText).toContain('Bonjour CoreS3 v0.7.1 !');
    await page.click('#btn-code-close');

    // 5. Retour aux applications -> Ouvrir STT
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-stt-transcribe"]');
    await expect(page.locator('#btn-stt-speak')).toBeVisible();
    await expect(page.locator('#stt-demo-transcript')).toBeVisible();

    // 6. Retour aux applications -> Ouvrir Commandes vocales
    await page.click('#btn-example-back');
    await page.click('[data-app-action="open-voice-commands"]');
    await expect(page.locator('#btn-cmd-speak')).toBeVisible();
    await expect(page.locator('.vk-cmd-chip')).toHaveCount(8);

    // 7. Basculer en anglais et vérifier les traductions
    await page.click('#studio-language button[lang="en"]');
    await expect(navButtons.nth(0)).toContainText('My assistant');
    await expect(navButtons.nth(1)).toContainText('Applications');
    await expect(navButtons.nth(2)).toContainText('My CoreS3');
    await expect(page.locator('#btn-cmd-speak')).toContainText('Speak a command');
  });
});
