import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const SCREENSHOT_DIR = path.resolve('tests/e2e/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const OSCAR_OPENAI_CONFIG = {
  schemaVersion: 1,
  profileName: 'Oscar',
  assistantName: 'Oscar',
  role: 'Assistant personnel francophone',
  provider: 'openai',
  language: 'fr-CH',
  voice: 'alloy',
  style: 'natural',
  tone: 'warm',
  accent: '',
  responseLength: 'short',
  volume: 65,
  muted: false,
  interaction: 'ptt',
  systemPrompt: "Tu t'appelles Oscar. Tu es amical et concis.",
  mic: {
    speechThresholdFloorRms: 380,
    minSpeechDurationMs: 250,
    minCaptureDurationMs: 350,
    minConsecutiveSpeechMs: 120,
    maxRecordDurationMs: 15000,
    silenceValidationMs: 1200,
  },
};

function attachStrictErrorGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.route('https://api.github.com/**', (route) => {
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tag_name: 'v0.4.0', assets: [] }),
    });
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err.stack || err.message || err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  return {
    assertClean() {
      expect(pageErrors, `Exceptions JS non gérées: ${pageErrors.join('\n')}`).toEqual([]);
      expect(consoleErrors, `Erreurs console inattendues: ${consoleErrors.join('\n')}`).toEqual([]);
    },
  };
}

async function connectOscarDevice(page, extraOpts = {}) {
  await page.addInitScript(createMockSerialInitScript(), {
    activeConfig: OSCAR_OPENAI_CONFIG,
    setupStatus: {
      wifiConfigured: true,
      wifiConnected: true,
      wifiSsid: 'Box_W7-096603',
      geminiKeyAvailable: false,
      openaiKeyAvailable: true,
      usbSetupAuthorized: true,
    },
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiConfigured: true,
      wifiSsid: 'Box_W7-096603',
      rssiDbm: -48,
      provider: 'openai',
      voice: 'alloy',
      model: 'gpt-realtime-2.1-mini',
      sessionState: 'CONNECTED',
      geminiKeyAvailable: false,
      openaiKeyAvailable: true,
      audioPlaying: false,
      micLevelRms: 0,
      lastError: '',
    },
    ...extraOpts,
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();
}

test('V051-1 — Navigation Mon assistant <-> Mon CoreS3 sans coupure USB ni sauvegarde inutile', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectOscarDevice(page);

  // 1. Mon assistant affiché par défaut après connexion
  await expect(page.locator('#header-nav')).toBeVisible();
  await expect(page.locator('#nav-assistant')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#view-device')).toBeHidden();
  await expect(page.locator('#btn-header-firmware')).toBeHidden();

  const cmdCountBefore = await page.evaluate(() => window.__vkTestHarness.getCommands().length);

  // 2. Navigation vers Mon CoreS3
  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();
  await expect(page.locator('#view-studio')).toBeHidden();
  await expect(page.locator('#nav-device')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#status-usb')).toHaveText('CoreS3 connecté');

  // 3. Événements USB ne changent PAS la vue sélectionnée
  await page.evaluate(() => {
    window.__vkTestHarness.emitEvent('status_changed', { state: 'READY', rssiDbm: -51 });
    window.__vkTestHarness.emitEvent('wifi_changed', { connected: true, rssiDbm: -51 });
  });
  await page.waitForTimeout(100);
  await expect(page.locator('#view-device')).toBeVisible();
  await expect(page.locator('#view-studio')).toBeHidden();

  // 4. Retour vers Mon assistant
  await page.click('#nav-assistant');
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#view-device')).toBeHidden();
  await expect(page.locator('#nav-assistant')).toHaveAttribute('aria-current', 'page');

  // Aucune commande USB (ni save_config, ni apply_config) n'a été déclenchée par la navigation
  const cmdCountAfter = await page.evaluate(() => window.__vkTestHarness.getCommands().length);
  expect(cmdCountAfter).toBe(cmdCountBefore);

  guard.assertClean();
});

test('V051-2 — Mon CoreS3 : Connexions, Services IA, Mes assistants et 3 accordéons fermés par défaut', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectOscarDevice(page);

  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();

  // Connexions (phrases compactes, pas de dBm, pas de formulaire Wi-Fi affiché en permanence)
  const connSec = page.locator('#device-section-connections');
  await expect(connSec).toContainText('Mon CoreS3 est connecté en USB.');
  await expect(connSec).toContainText('Box_W7-096603');
  await expect(connSec).toContainText('La réception est excellente.');
  await expect(connSec).not.toContainText('dBm');

  // Services IA
  const provSec = page.locator('#device-section-providers');
  await expect(provSec).toContainText('OpenAI est configuré et utilisé par Oscar.');
  await expect(provSec).toContainText("Gemini n'est pas configuré.");

  // Mes assistants
  const profSec = page.locator('#device-section-profiles');
  await expect(profSec).toContainText("J'utilise actuellement le profil Oscar.");
  await expect(profSec.locator('#device-btn-create-profile')).toBeVisible();
  await expect(profSec.locator('#device-btn-manage-profiles')).toBeVisible();

  // Les 3 sections techniques sont fermées par défaut
  for (const id of ['maintenance', 'diagnostics', 'reset']) {
    await expect(page.locator(`#accordion-btn-${id}`)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator(`#accordion-panel-${id}`)).toBeHidden();
  }

  // Ouverture et fermeture de Maintenance
  await page.click('#accordion-btn-maintenance');
  await expect(page.locator('#accordion-btn-maintenance')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#accordion-panel-maintenance')).toBeVisible();
  const pkgVersion = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')).version.replace(/[+-]/g, '.');
  await expect(page.locator('#accordion-panel-maintenance')).toContainText(`v${pkgVersion}`);
  await expect(page.locator('#accordion-panel-maintenance')).toContainText('v0.4.0');
  await page.click('#accordion-btn-maintenance');
  await expect(page.locator('#accordion-panel-maintenance')).toBeHidden();

  // Ouverture et fermeture de Diagnostic
  await page.click('#accordion-btn-diagnostics');
  await expect(page.locator('#accordion-panel-diagnostics')).toBeVisible();
  await expect(page.locator('#accordion-panel-diagnostics')).toContainText('dBm');
  await page.click('#accordion-btn-diagnostics');
  await expect(page.locator('#accordion-panel-diagnostics')).toBeHidden();

  // Ouverture et fermeture de Réinitialisation
  await page.click('#accordion-btn-reset');
  await expect(page.locator('#accordion-panel-reset')).toBeVisible();
  await expect(page.locator('#accordion-panel-reset')).toContainText('Tout réinitialiser');
  await page.click('#accordion-btn-reset');
  await expect(page.locator('#accordion-panel-reset')).toBeHidden();

  // Ouverture de l'éditeur Wi-Fi au clic sur le SSID
  await page.click('#device-wifi-ssid-btn');
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await expect(page.locator('#device-action-dialog')).toContainText('Réseau Wi-Fi');
  await page.locator('#device-action-dialog button', { hasText: 'Fermer' }).click();
  await expect(page.locator('#device-action-dialog')).toBeHidden();

  // Ouverture de l'éditeur Service IA (Gemini -> Ajouter) sans changer le fournisseur actif
  await page.click('#device-provider-btn-gemini');
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await expect(page.locator('#device-action-dialog')).toContainText('Ajouter Gemini');
  await page.locator('#device-action-dialog input.vk-input').fill('AIzaSyTestKey1234567890');
  await page.locator('#device-action-dialog button', { hasText: 'Vérifier et enregistrer' }).click();
  await expect(page.locator('#device-action-dialog')).toBeHidden();
  await expect(provSec).toContainText('OpenAI est configuré et utilisé par Oscar.');
  await expect(provSec).toContainText('Gemini est configuré.');

  // Gestion des profils : ouvrir Gérer mes assistants
  await page.click('#device-btn-manage-profiles');
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await expect(page.locator('#device-action-dialog')).toContainText('Mes assistants');
  await page.locator('#device-action-dialog button', { hasText: 'Fermer' }).click();

  guard.assertClean();
});

test('V051-3 — Conversation en cours reste contrôlable depuis Mon CoreS3', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectOscarDevice(page);

  // Démarrer la conversation depuis Mon assistant -> LISTENING
  await page.click('#studio-voice-btn');
  await expect(page.locator('#studio-voice-btn')).toHaveText('TERMINER');

  // Basculer sur Mon CoreS3 pendant que le CoreS3 répond (SPEAKING)
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'SPEAKING', audioPlaying: true });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'SPEAKING', audioPlaying: true });
  });
  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();

  // La barre de conversation active doit permettre d'interrompre via STOP
  await expect(page.locator('#vk-live-bar')).toBeVisible();
  await expect(page.locator('#live-bar-voice-btn')).toHaveText('STOP');
  await page.click('#live-bar-voice-btn');
  await expect(page.locator('#vk-live-bar')).toBeHidden();

  guard.assertClean();
});

test('V051-4 — Captures visuelles obligatoires (1366x768, 1920x1080, 2560x1440)', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  async function assertNoOverflowAndNoHiddenLeaks() {
    const metrics = await page.evaluate(() => {
      const hiddenLeaks = [];
      for (const node of document.querySelectorAll('[hidden]')) {
        if (getComputedStyle(node).display !== 'none') {
          hiddenLeaks.push(node.id || node.className || node.tagName);
        }
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hiddenLeaks,
      };
    });
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.hiddenLeaks).toEqual([]);
  }

  // 1920x1080 — Suite complète des 8 captures demandées
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(createMockSerialInitScript(), {
    activeConfig: OSCAR_OPENAI_CONFIG,
    setupStatus: {
      wifiConfigured: true,
      wifiConnected: true,
      wifiSsid: 'Box_W7-096603',
      geminiKeyAvailable: false,
      openaiKeyAvailable: true,
      usbSetupAuthorized: true,
    },
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiConfigured: true,
      wifiSsid: 'Box_W7-096603',
      rssiDbm: -48,
      provider: 'openai',
      voice: 'alloy',
      model: 'gpt-realtime-2.1-mini',
      sessionState: 'CONNECTED',
      geminiKeyAvailable: false,
      openaiKeyAvailable: true,
      audioPlaying: false,
      micLevelRms: 0,
      lastError: '',
    },
  });

  // 1. Écran d'accueil
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#view-home')).toBeVisible();
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-01-home.png'), fullPage: true });

  // 2. Mon assistant (1920x1080)
  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-02-assistant.png'), fullPage: true });

  // Mon assistant à 1366x768 et 2560x1440
  await page.setViewportSize({ width: 1366, height: 768 });
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-02-assistant-1366.png'), fullPage: true });

  await page.setViewportSize({ width: 2560, height: 1440 });
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-02-assistant-2560.png'), fullPage: true });

  // Retour à 1920x1080 pour la suite
  await page.setViewportSize({ width: 1920, height: 1080 });

  // 3. Mon assistant pendant une conversation simulée
  await page.click('#studio-voice-btn');
  await expect(page.locator('#studio-voice-btn')).toHaveText('TERMINER');
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'LISTENING', micLevelRms: 3400 });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'LISTENING', micLevelRms: 3400 });
  });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-03-assistant-talking.png'), fullPage: true });

  // Fin de conversation simulée
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'READY', audioPlaying: false, micLevelRms: 0 });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'READY', audioPlaying: false, micLevelRms: 0 });
  });

  // 4. Mon CoreS3 (1920x1080 et 1366x768)
  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();
  await page.waitForTimeout(220);
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-04-cores3.png'), fullPage: true });

  await page.setViewportSize({ width: 1366, height: 768 });
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-04-cores3-1366.png'), fullPage: true });
  await page.setViewportSize({ width: 1920, height: 1080 });

  // 5. Modification du Wi-Fi
  await page.click('#device-wifi-ssid-btn');
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await page.waitForTimeout(120);
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-05-wifi-editor.png'), fullPage: true });
  await page.locator('#device-action-dialog button', { hasText: 'Fermer' }).click();

  // 6. Modification d'un service IA
  await page.click('#device-provider-btn-openai');
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-06-provider-editor.png'), fullPage: true });
  await page.locator('#device-action-dialog button', { hasText: 'Fermer' }).click();

  // 7. Maintenance ouverte
  await page.click('#accordion-btn-maintenance');
  await expect(page.locator('#accordion-panel-maintenance')).toBeVisible();
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-07-maintenance-open.png'), fullPage: true });
  await page.click('#accordion-btn-maintenance');

  // 8. Diagnostic ouvert
  await page.click('#accordion-btn-diagnostics');
  await expect(page.locator('#accordion-panel-diagnostics')).toBeVisible();
  await assertNoOverflowAndNoHiddenLeaks();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v051-08-diagnostic-open.png'), fullPage: true });

  guard.assertClean();
});
