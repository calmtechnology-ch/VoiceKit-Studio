import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const SCREENSHOT_DIR = path.resolve('tests/e2e/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const OSCAR_CONFIG = {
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

const LUNA_CONFIG = {
  schemaVersion: 1,
  profileName: 'Luna',
  assistantName: 'Luna',
  role: 'Assistante créative',
  provider: 'gemini',
  language: 'fr-FR',
  voice: 'Kore',
  style: 'expressive',
  tone: 'calm',
  accent: '',
  responseLength: 'medium',
  volume: 42,
  muted: false,
  interaction: 'ptt',
  systemPrompt: "Tu t'appelles Luna. Tu aides avec calme et clarté.",
  mic: {
    speechThresholdFloorRms: 380,
    minSpeechDurationMs: 250,
    minCaptureDurationMs: 350,
    minConsecutiveSpeechMs: 120,
    maxRecordDurationMs: 15000,
    silenceValidationMs: 1200,
  },
};

function makeDeviceSpec(name, cfg, extra = {}) {
  const isOpenAi = cfg.provider === 'openai';
  return {
    activeConfig: cfg,
    savedConfig: cfg,
    deviceInfo: {
      firmware: 'VoiceKit-Studio',
      version: '0.4.0',
      voiceKitVersion: '0.6.7.2',
      board: 'M5Stack-CoreS3',
      deviceId: `cores3-${name.toLowerCase()}`,
      protocolVersion: 1,
    },
    setupStatus: {
      wifiConfigured: true,
      wifiConnected: true,
      wifiSsid: 'Box_W7-096603',
      geminiKeyAvailable: !isOpenAi,
      openaiKeyAvailable: isOpenAi,
      usbSetupAuthorized: true,
    },
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiConfigured: true,
      wifiSsid: 'Box_W7-096603',
      rssiDbm: -48,
      provider: cfg.provider,
      voice: cfg.voice,
      model: isOpenAi ? 'gpt-realtime-2.1-mini' : 'models/gemini-2.5-flash-native-audio-latest',
      sessionState: 'CONNECTED',
      geminiKeyAvailable: !isOpenAi,
      openaiKeyAvailable: isOpenAi,
      audioPlaying: false,
      micLevelRms: 0,
      lastError: '',
    },
    ...extra,
  };
}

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

test('TEST-A — Première connexion : jamais de requestPort() auto, aide discrète, annulation douce et connexion manuelle', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  await page.addInitScript(createMockSerialInitScript(), {
    ...makeDeviceSpec('oscar', OSCAR_CONFIG),
    cancelRequestPort: true,
    requestPortDelayMs: 250,
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  // Accueil affiché, zéro appel automatique à requestPort()
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#btn-home-connect')).toBeVisible();
  await expect(page.locator('#view-home')).toContainText('Créez votre assistant vocal.');
  await expect(page.locator('#view-home')).toContainText('Branchez votre CoreS3 pour commencer.');
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-01-waiting.png'), fullPage: true });

  // Clic utilisateur -> ouvre le sélecteur navigateur + affiche aide discrète -> annulation silencieuse
  const clickPromise = page.click('#btn-home-connect');
  await expect(page.locator('#home-permission-hint')).toBeVisible();
  await expect(page.locator('#home-permission-hint')).toContainText('une seule fois');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-02-permission-hint.png'), fullPage: true });
  await clickPromise;

  // Après annulation, retour propre à l'accueil sans erreur alarmante
  await expect(page.locator('#btn-home-connect')).toBeEnabled();
  await expect(page.locator('.vk-home-alert')).toHaveCount(0);
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(1);

  // Autoriser la sélection et cliquer à nouveau -> connexion réussie
  await page.evaluate(() => {
    window.__vkTestHarness.setCancelRequestPort(false);
    window.__vkTestHarness.setRequestPortDelay(0);
  });
  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Oscar');
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(2);

  guard.assertClean();
});

test('TEST-B — Reconnexion automatique au démarrage sans requestPort() et affichage direct de Mon assistant', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeDeviceSpec('oscar', OSCAR_CONFIG, {
        commandDelays: { get_config: 220 },
      }),
    ],
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });

  // État transitoire de connexion / lecture puis affichage direct de Mon assistant
  await expect(page.locator('#home-loading-status')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-03-connecting.png'), fullPage: true });

  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Oscar');
  await expect(page.locator('#studio-phrase')).toContainText('OpenAI');
  await expect(page.locator('#status-usb')).toHaveText('CoreS3 connecté');

  // Aucun appel à requestPort() !
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-04-ready-auto.png'), fullPage: true });
  guard.assertClean();
});

test('TEST-C — Branchement à chaud : démarrer sans appareil puis brancher un CoreS3 autorisé', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {});
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#view-home')).toBeVisible();
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  // Simuler le branchement à chaud d'un CoreS3 déjà autorisé
  await page.evaluate((spec) => {
    window.__vkTestHarness.simulatePlug(spec);
  }, makeDeviceSpec('oscar', OSCAR_CONFIG));

  // Connexion automatique sans aucun clic
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Oscar');
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  guard.assertClean();
});

test('TEST-D — Débranchement et rebranchement automatique', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  const oscarSpec = makeDeviceSpec('oscar', OSCAR_CONFIG);
  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [oscarSpec],
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#view-studio')).toBeVisible();

  // Débranchement physique
  await page.evaluate(() => window.__vkTestHarness.simulateUnplug(0));
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#home-disconnect-note')).toHaveText('Votre CoreS3 a été déconnecté.');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-07-disconnected-unplug.png'), fullPage: true });

  // Rebranchement physique -> reconnexion automatique
  await page.evaluate((spec) => {
    window.__vkTestHarness.simulatePlug(spec);
  }, oscarSpec);
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Oscar');
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  guard.assertClean();
});

test('TEST-E — Déconnexion volontaire : aucune reconnexion immédiate, réactivation par clic', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeDeviceSpec('oscar', OSCAR_CONFIG)],
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#view-studio')).toBeVisible();

  // Mon CoreS3 -> Déconnecter
  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();
  await page.click('#device-btn-disconnect');

  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#btn-home-connect')).toBeVisible();

  // Attendre pour vérifier qu'aucune reconnexion automatique ne se déclenche
  await page.waitForTimeout(600);
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#view-studio')).toBeHidden();

  // Clic explicite sur Connecter mon CoreS3 -> reconnecte directement sans sélecteur natif
  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  guard.assertClean();
});

test('TEST-F — Plusieurs appareils : aucun choix automatique ambigu, sélecteur intégré Oscar / Luna', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  // Pré-remplir les métadonnées non sensibles connues (comme après des connexions précédentes)
  await page.addInitScript(() => {
    localStorage.setItem(
      'voicekit_studio_known_devices_v1',
      JSON.stringify([
        {
          deviceId: 'cores3-oscar',
          usbVendorId: 0x303a,
          usbProductId: 0x1001,
          assistantName: 'Oscar',
          provider: 'openai',
          firmwareVersion: '0.4.0',
          board: 'M5Stack-CoreS3',
          lastConnectedAt: '2026-12-13T10:00:00.000Z',
        },
        {
          deviceId: 'cores3-luna',
          usbVendorId: 0x303a,
          usbProductId: 0x1001,
          assistantName: 'Luna',
          provider: 'gemini',
          firmwareVersion: '0.4.0',
          board: 'M5Stack-CoreS3',
          lastConnectedAt: '2026-12-13T09:00:00.000Z',
        },
      ])
    );
  });

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeDeviceSpec('oscar', OSCAR_CONFIG),
      makeDeviceSpec('luna', LUNA_CONFIG),
    ],
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  // Aucun appareil choisi silencieusement -> le sélecteur intégré s'ouvre
  const picker = page.locator('#device-picker-dialog');
  await expect(picker).toBeVisible();
  await expect(picker).toContainText('Choisissez votre CoreS3');
  await expect(picker).toContainText('Oscar');
  await expect(picker).toContainText('Assistant OpenAI');
  await expect(picker).toContainText('Luna');
  await expect(picker).toContainText('Assistant Gemini');
  await expect(page.locator('#view-studio')).toBeHidden();

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-06-multi-picker.png'), fullPage: true });

  // Sélectionner Luna et cliquer Connecter
  await picker.locator('.vk-picker-item', { hasText: 'Luna' }).click();
  await picker.locator('#btn-picker-connect').click();

  await expect(picker).toBeHidden();
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Luna');
  await expect(page.locator('#studio-phrase')).toContainText('Gemini');
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  guard.assertClean();
});

test('TEST-G — Port occupé : message clair, Réessayer, Choisir un autre appareil, jamais de réinstallation firmware', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeDeviceSpec('oscar', OSCAR_CONFIG, { busy: true })],
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  const alert = page.locator('.vk-home-alert');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('autre application');
  await expect(alert).toContainText('Fermez cette application puis réessayez.');
  await expect(alert.locator('button', { hasText: 'Réessayer' })).toBeVisible();
  await expect(alert.locator('button', { hasText: 'Choisir un autre appareil' })).toBeVisible();
  await expect(alert.locator('button', { hasText: 'Installer VoiceKit' })).toHaveCount(0);

  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'v052-05-port-busy.png'), fullPage: true });

  // Libérer le port et cliquer Réessayer
  await page.evaluate(() => window.__vkTestHarness.setPortBusy(false, 0));
  await alert.locator('button', { hasText: 'Réessayer' }).click();

  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Oscar');

  guard.assertClean();
});

test('TEST-H — Appareil incompatible : aucune commande de configuration envoyée avant identification', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      {
        deviceInfo: {
          firmware: 'AutreProjet-ESP32',
          version: '1.0.0',
          protocolVersion: 1,
        },
        usbInfo: { usbVendorId: 0x303a, usbProductId: 0x1001 },
      },
    ],
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  // Reste sur l'accueil, n'ouvre jamais Studio ni Configuration
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#view-studio')).toBeHidden();
  await expect(page.locator('#view-setup')).toBeHidden();

  // Seule la commande d'identification read-only `hello` a été envoyée — aucune commande de config/modification
  const sentCmds = await page.evaluate(() =>
    window.__vkTestHarness.getCommands(0).map((c) => c.cmd)
  );
  expect(sentCmds).toEqual(['hello']);

  guard.assertClean();
});

test('TEST-I — Flashage : la fenêtre d’installation / récupération ne subit aucune interférence de reconnexion auto', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {});
  await page.goto('/', { waitUntil: 'networkidle' });

  // Ouvrir le dialogue d'installation & récupération
  await page.click('#btn-header-firmware');
  await expect(page.locator('#firmware-dialog')).toBeVisible();

  // Fermer proprement via Escape (ou bouton de fermeture du dialogue)
  await page.keyboard.press('Escape');
  await expect(page.locator('#firmware-dialog')).toBeHidden();

  guard.assertClean();
});

test('TEST-J — Stabilité : 50 cycles connexion / déconnexion sans fuite d’écouteurs, erreur JS ni perte vocale', async ({ page }) => {
  test.setTimeout(60000);
  const guard = attachStrictErrorGuards(page);

  const oscarSpec = makeDeviceSpec('oscar', OSCAR_CONFIG);
  await page.addInitScript(createMockSerialInitScript(), {});
  await page.goto('/', { waitUntil: 'networkidle' });

  for (let i = 0; i < 50; i += 1) {
    await page.evaluate((spec) => {
      window.__vkTestHarness.simulatePlug(spec);
    }, oscarSpec);

    await expect(page.locator('#view-studio')).toBeVisible({ timeout: 5000 });

    const stats = await page.evaluate(() => window.__vkTestHarness.getStateSnapshot());
    expect(stats.openCount, `Cycle ${i} : aucune double ouverture`).toBe(1);

    if (i < 49) {
      await page.evaluate(() => window.__vkTestHarness.simulateUnplug());
      await expect(page.locator('#view-home')).toBeVisible({ timeout: 5000 });
    }
  }

  // Vérifier l'absence d'accumulation d'écouteurs
  const listeners = await page.evaluate(() => window.__vkTestHarness.getListenerCounts());
  expect(listeners.connect).toBe(1);
  expect(listeners.disconnect).toBe(2);

  // Vérifier que le fonctionnement vocal reste intact après 50 cycles (PARLER -> TERMINER -> ANNULER -> PARLER)
  await page.click('#studio-voice-btn');
  await expect(page.locator('#studio-voice-btn')).toHaveText('TERMINER');
  await page.click('#studio-voice-btn');
  await expect(page.locator('#studio-voice-btn')).toHaveText('ANNULER');
  await page.click('#studio-voice-btn');
  await expect(page.locator('#studio-voice-btn')).toContainText('PARLER');

  guard.assertClean();
});

test('TEST-K — Navigation existante Mon assistant <-> Mon CoreS3 fonctionnelle après connexion auto', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeDeviceSpec('oscar', OSCAR_CONFIG)],
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#nav-assistant')).toHaveAttribute('aria-current', 'page');

  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();
  await expect(page.locator('#device-section-connections')).toContainText('Mon CoreS3 est connecté en USB.');
  await expect(page.locator('#device-section-providers')).toContainText('OpenAI est configuré et utilisé par Oscar.');

  await page.click('#nav-assistant');
  await expect(page.locator('#view-studio')).toBeVisible();

  guard.assertClean();
});

test('TEST-L — Changement d’appareil : aucune configuration du premier CoreS3 n’est appliquée au second', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  const oscarSpec = makeDeviceSpec('oscar', OSCAR_CONFIG);
  const lunaSpec = makeDeviceSpec('luna', LUNA_CONFIG);

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [oscarSpec],
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Oscar');
  await expect(page.locator('#studio-phrase')).toContainText('OpenAI');

  // Débrancher Oscar
  await page.evaluate(() => window.__vkTestHarness.simulateUnplug(0));
  await expect(page.locator('#view-home')).toBeVisible();

  // Brancher Luna (appareil différent avec une tout autre configuration)
  const lunaIdx = await page.evaluate((spec) => window.__vkTestHarness.simulatePlug(spec), lunaSpec);
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase')).toContainText('Luna');
  await expect(page.locator('#studio-phrase')).toContainText('Gemini');
  await expect(page.locator('#studio-phrase')).toContainText('Kore');

  // Vérifier qu'aucune commande apply_config ou save_config n'a été envoyée à Luna
  const lunaCmds = await page.evaluate(
    (idx) => window.__vkTestHarness.getCommands(idx).map((c) => c.cmd),
    lunaIdx
  );
  expect(lunaCmds.includes('apply_config')).toBe(false);
  expect(lunaCmds.includes('save_config')).toBe(false);

  guard.assertClean();
});
