import { expect, test } from '@playwright/test';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const initMockSerial = createMockSerialInitScript();

test.describe('VoiceKit Studio v0.7.0 — Application Engine & Quiz (Local Edition)', () => {
  test('Bibliothèque Applications, configuration Quiz FR/EN, essai, activation et retour assistant (FW v0.5.0)', async ({ page }) => {
    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        {
          deviceInfo: {
            version: '0.5.0',
            applicationEngineVersion: 1,
            activeAppId: 'personal-assistant',
          },
          capabilities: {
            supportsProvisioning: true,
            supportsDisplayLanguage: true,
            supportsApplications: true,
            applicationEngineVersion: 1,
            maxApplicationBytes: 32768,
            hardwareCapabilities: ['display', 'touch', 'microphone', 'speaker', 'storage'],
          },
        },
      ],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();
    await expect(page.locator('#nav-applications')).toBeVisible();
    await expect(page.locator('#nav-assistant')).toBeVisible();
    await expect(page.locator('#nav-device')).toBeVisible();

    // Ouvrir l'onglet Applications
    await page.click('#nav-applications');
    await expect(page.locator('#view-applications')).toBeVisible();

    // Vérifier les 5 cartes réelles du catalogue v0.7.1
    const cards = page.locator('.vk-app-card');
    await expect(cards).toHaveCount(5);
    await expect(page.locator('.vk-app-card[data-app-id="personal-assistant"] .vk-app-badge')).toContainText('Active');

    // Ouvrir la configuration du Quiz interactif
    await page.click('.vk-app-card[data-app-id="interactive-quiz"] [data-app-action="open-interactive-quiz"]');
    await expect(page.locator('#quiz-interactive-sentences')).toBeVisible();
    await expect(page.locator('#quiz-interactive-sentences')).toContainText('Je souhaite faire un quiz de');
    await expect(page.locator('#quiz-interactive-sentences')).not.toContainText('[');

    // Essayer le quiz (prévisualisation temporaire)
    await page.click('#btn-quiz-preview');
    await expect(page.locator('.vk-quiz-topbar .vk-app-badge.is-preview')).toBeVisible();

    // Activer le quiz sur le CoreS3 (persistant)
    await page.click('#btn-quiz-activate');
    await expect(page.locator('.vk-quiz-topbar .vk-app-badge')).toContainText('Active');

    // Basculer en anglais et vérifier les phrases interactives EN
    await page.click('#studio-language button[lang="en"]');
    await expect(page.locator('#quiz-interactive-sentences')).toContainText('I want to take a');
    await expect(page.locator('#btn-quiz-preview')).toContainText('Try on my CoreS3');
    await expect(page.locator('#btn-quiz-activate')).toContainText('Activate on my CoreS3');

    // Revenir à l'assistant personnel
    await page.click('#btn-quiz-stop');
    await page.click('#btn-example-back');
    await expect(page.locator('.vk-app-card[data-app-id="personal-assistant"] .vk-app-badge')).toContainText('Active');
  });

  test('Compatibilité firmware v0.4.1 : aucune commande applicative envoyée et bannière de mise à jour', async ({ page }) => {
    await page.addInitScript(initMockSerial, {
      authorizedDevices: [
        {
          deviceInfo: {
            version: '0.4.1',
          },
          capabilities: {
            supportsProvisioning: true,
            supportsDisplayLanguage: true,
            supportsApplications: false,
          },
        },
      ],
    });

    await page.goto('/');
    await expect(page.locator('#header-nav')).toBeVisible();

    await page.click('#nav-applications');
    await expect(page.locator('.vk-apps-compat-banner')).toBeVisible();
    await expect(page.locator('#btn-apps-update-firmware')).toBeVisible();

    // Vérifier qu'aucune commande applicative n'a été envoyée au firmware v0.4.1
    const sentCommands = await page.evaluate(() => {
      return window.__vkMockSerial?.getCommandLog?.(0)?.map((c) => c.cmd) || [];
    });
    expect(sentCommands).not.toContain('get_active_application');
    expect(sentCommands).not.toContain('activate_application');
    expect(sentCommands).not.toContain('preview_application');
  });
});
