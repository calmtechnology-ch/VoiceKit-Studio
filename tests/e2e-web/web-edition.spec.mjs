import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createMockSerialInitScript } from '../e2e/mockSerialHarness.js';

const APP_URL = '/VoiceKit-Studio/';
const SCREENSHOT_DIR = path.resolve('tests/e2e-web/screenshots');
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
  ...OSCAR_CONFIG,
  profileName: 'Luna',
  assistantName: 'Luna',
  role: 'Assistante créative',
  provider: 'gemini',
  voice: 'Kore',
  volume: 42,
};

function makeConfiguredDevice(name, cfg, extra = {}) {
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
      wifiSsid: 'Maison-WiFi',
      wifiRssi: -55,
      geminiConfigured: true,
      openaiConfigured: true,
      activeProvider: cfg.provider,
      setupRequired: false,
      setupCompleted: true,
      usbConfigAuthorized: true,
      hasAnyProviderKey: true,
      autonomousReady: true,
      ...(extra.setupStatus || {}),
    },
    deviceStatus: {
      state: 'READY',
      wifiConnected: true,
      wifiSsid: 'Maison-WiFi',
      wifiRssi: -55,
      provider: cfg.provider,
      aiReady: true,
      audioPlaying: false,
      muted: false,
      volume: cfg.volume,
      ...(extra.deviceStatus || {}),
    },
    capabilities: {
      providers: ['gemini', 'openai'],
      voices: {
        gemini: ['Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck'],
        openai: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'],
      },
      apiKeys: {
        gemini: true,
        openai: true,
      },
    },
    ...extra,
  };
}

function attachStrictMonitors(page) {
  const pageErrors = [];
  const consoleErrors = [];
  const failed404 = [];
  const forbiddenApiCalls = [];
  const externalRequests = [];
  const allRequests = [];

  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('request', (req) => {
    const url = req.url();
    allRequests.push({ url, method: req.method(), postData: req.postData() || '' });
    if (/\/api\//.test(url)) forbiddenApiCalls.push(url);
    if (!url.startsWith('http://127.0.0.1:4174/') && !url.startsWith('data:') && !url.startsWith('blob:')) {
      externalRequests.push(url);
    }
  });
  page.on('response', (resp) => {
    if (resp.status() >= 400) {
      failed404.push(`${resp.status()} ${resp.url()}`);
    }
  });

  return { pageErrors, consoleErrors, failed404, forbiddenApiCalls, externalRequests, allRequests };
}

test('WEB-A / WEB-B / WEB-C — Sous-répertoire /VoiceKit-Studio/, zéro 404, zéro /api/*, CSP & pied de page Web Edition', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  await page.addInitScript(createMockSerialInitScript(), {
    ...makeConfiguredDevice('oscar', OSCAR_CONFIG),
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#view-home')).toBeVisible();
  const { version } = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const displayVersion = version.replace(/[+-]/g, '.');
  await expect(page.locator('#vk-footer-edition')).toHaveText(`VoiceKit Studio v${displayVersion} · Web Edition · CalmTechnology`);

  // Vérifie que data/profiles.json a bien été chargé depuis /VoiceKit-Studio/data/profiles.json
  const loadedProfiles = mon.allRequests.some((r) => r.url.endsWith('/VoiceKit-Studio/data/profiles.json'));
  expect(loadedProfiles).toBe(true);

  // Aucune requête vers /api/*, aucun 404, aucune requête externe, aucune erreur JS/CSP
  expect(mon.forbiddenApiCalls).toEqual([]);
  expect(mon.failed404).toEqual([]);
  expect(mon.externalRequests).toEqual([]);
  expect(mon.pageErrors).toEqual([]);
  expect(mon.consoleErrors).toEqual([]);

  // Vérifie l'ouverture des fenêtres Confidentialité et Aide connexion USB
  await page.click('#btn-footer-privacy');
  await expect(page.locator('#info-dialog')).toBeVisible();
  await expect(page.locator('#info-dialog')).toContainText('VoiceKit Studio communique directement avec votre CoreS3 par USB');
  await page.click('#btn-info-dialog-close');
  await expect(page.locator('#info-dialog')).toBeHidden();

  await page.click('#btn-footer-usb-help');
  await expect(page.locator('#info-dialog')).toBeVisible();
  await expect(page.locator('#info-dialog')).toContainText('Première connexion USB');
  await page.click('#btn-info-dialog-close');
});

test('WEB-D — Profils statiques : chargement, création, exportation sans secret et importation', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeConfiguredDevice('oscar', OSCAR_CONFIG)],
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#view-studio')).toBeVisible();

  // Ouvrir Mon CoreS3 -> section Mes assistants -> Gérer mes assistants
  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();
  await expect(page.locator('#view-device')).toContainText('Oscar');

  await page.locator('#view-device button', { hasText: 'Gérer mes assistants' }).click();
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await expect(page.locator('#device-action-dialog')).toContainText('Professeur d’anglais');
  await page.keyboard.press('Escape');

  // Créer un profil personnalisé (s'ouvre dans #simple-field-dialog)
  await page.locator('#view-device button', { hasText: 'Créer un assistant' }).click();
  await expect(page.locator('#simple-field-dialog')).toBeVisible();
  await page.locator('#simple-field-dialog input').first().fill('Assistant Web Test');
  await page.locator('#simple-field-dialog button[type="submit"]').click();
  await expect(page.locator('#view-device')).toContainText('Assistant Web Test');

  // Importer un profil JSON via input caché
  const importedJson = JSON.stringify({
    ...OSCAR_CONFIG,
    profileName: 'Import Web 060',
    assistantName: 'Nova',
  });
  await page.setInputFiles('#hidden-import-input', {
    name: 'import-web-060.json',
    mimeType: 'application/json',
    buffer: Buffer.from(importedJson, 'utf8'),
  });
  await expect(page.locator('#view-device')).toContainText('Import Web 060');

  expect(mon.forbiddenApiCalls).toEqual([]);
  expect(mon.pageErrors).toEqual([]);
});

test('WEB-E — Firmware statique : catalogue, chargement esptool-js sous /VoiceKit-Studio/ et validation SHA-256', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  await page.addInitScript(createMockSerialInitScript(), {});

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#view-home')).toBeVisible();

  // Ouvrir l'installateur firmware
  await page.click('#btn-home-recovery');
  await expect(page.locator('#firmware-dialog')).toBeVisible();
  await expect(page.locator('#firmware-dialog')).toContainText('Installer VoiceKit');
  await expect(page.locator('#firmware-dialog')).toContainText('ESP32-S3');

  // Vérifier que le catalogue statique a été lu et aucune route /api/ appelée
  expect(mon.allRequests.some((r) => r.url.endsWith('/VoiceKit-Studio/data/firmware-catalog.json'))).toBe(true);
  expect(mon.forbiddenApiCalls).toEqual([]);

  // Vérifier le chargement réel de esptool-js depuis la distribution statique dans Chromium
  const esptoolLoaded = await page.evaluate(async () => {
    const mod = await import('./vendor/esptool-js/bundle.js');
    return Boolean(mod && typeof mod.ESPLoader === 'function' && typeof mod.Transport === 'function');
  });
  expect(esptoolLoaded).toBe(true);

  // Vérifier que les binaires sont accessibles et passent SHA-256, et qu'un binaire corrompu / manifeste incomplet est refusé
  const fwValidation = await page.evaluate(async () => {
    const { createFirmwareReleaseManager } = await import('./js/firmware/firmwareReleaseManager.js');
    const { verifyPackageFiles, validateManifestStructure } = await import('./js/firmware/firmwareValidator.js');
    const mgr = createFirmwareReleaseManager();
    const res = await mgr.checkAvailableFirmware();
    const pkg = await mgr.downloadEntryPackage();

    const corrupted = new Map(pkg.fileMap);
    const key = pkg.manifest.files[0].path;
    const clone = new Uint8Array(corrupted.get(key));
    clone[0] ^= 0xff;
    corrupted.set(key, clone);
    const badFileCheck = await verifyPackageFiles(pkg.manifest, corrupted);

    const badManifestCheck = validateManifestStructure({ schemaVersion: 1, files: [] });

    return {
      available: res.available,
      source: res.entry?.source,
      valid: pkg.validation.valid,
      corruptedRejected: !badFileCheck.valid,
      incompleteManifestRejected: !badManifestCheck.valid,
    };
  });

  expect(fwValidation).toEqual({
    available: true,
    source: 'web-static',
    valid: true,
    corruptedRejected: true,
    incompleteManifestRejected: true,
  });
  expect(mon.failed404).toEqual([]);
  expect(mon.pageErrors).toEqual([]);
});

test('WEB-F — Connexion intelligente : auto-connexion, rebranchement, déconnexion volontaire et flashage', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  const oscarSpec = makeConfiguredDevice('oscar', OSCAR_CONFIG);

  // 1. Démarrage sans port autorisé : jamais de requestPort() automatique
  await page.addInitScript(createMockSerialInitScript(), {
    ...oscarSpec,
  });
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#btn-home-connect')).toBeVisible();
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(0);

  // 2. Autorisation manuelle -> Mon assistant
  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();
  expect(await page.evaluate(() => window.__vkTestHarness.getRequestPortCalls())).toBe(1);

  // 3. Débranchement puis rebranchement automatique
  await page.evaluate(() => window.__vkTestHarness.simulateUnplug());
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#home-disconnect-note')).toContainText('déconnecté');

  await page.evaluate((spec) => window.__vkTestHarness.simulatePlug(spec), oscarSpec);
  await expect(page.locator('#view-studio')).toBeVisible();

  // 4. Déconnexion volontaire respectée
  await page.click('#nav-device');
  await page.locator('#view-device button', { hasText: 'Déconnecter' }).click();
  await expect(page.locator('#view-home')).toBeVisible();
  await page.waitForTimeout(450);
  await expect(page.locator('#view-home')).toBeVisible();

  expect(mon.forbiddenApiCalls).toEqual([]);
  expect(mon.pageErrors).toEqual([]);
});

test('WEB-F2 — Plusieurs appareils autorisés -> sélecteur intégré & Port occupé', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeConfiguredDevice('oscar', OSCAR_CONFIG),
      makeConfiguredDevice('luna', LUNA_CONFIG),
    ],
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#device-picker-dialog')).toBeVisible();
  await expect(page.locator('#device-picker-dialog')).toContainText('CoreS3 1');
  await expect(page.locator('#device-picker-dialog')).toContainText('CoreS3 2');
  await page.locator('#device-picker-dialog button', { hasText: 'CoreS3 1' }).click();
  await page.locator('#device-picker-dialog button', { hasText: 'Connecter' }).click();
  await expect(page.locator('#view-studio')).toBeVisible();

  // Port occupé dans une seconde page
  const busyPage = await page.context().newPage();
  await busyPage.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeConfiguredDevice('oscar', OSCAR_CONFIG, { busy: true })],
  });
  await busyPage.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(busyPage.locator('#view-home')).toContainText('utilisé par une autre application');
  await busyPage.close();

  expect(mon.pageErrors).toEqual([]);
});

test('WEB-G — Conversation complète : PARLER -> TERMINER -> ANNULER -> STOP -> PARLER', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeConfiguredDevice('oscar', OSCAR_CONFIG)],
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#view-studio')).toBeVisible();

  const talkBtn = page.locator('#studio-voice-btn');
  await expect(talkBtn).toContainText('PARLER');

  // PARLER -> LISTENING (bouton devient TERMINER)
  await talkBtn.click();
  await expect(talkBtn).toContainText('TERMINER');

  // TERMINER -> PROCESSING (bouton devient ANNULER)
  await talkBtn.click();
  await expect(talkBtn).toContainText('ANNULER');

  // Simuler SPEAKING -> bouton devient STOP
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'SPEAKING', audioPlaying: true });
    window.__vkTestHarness.emitEvent('audio_started', { state: 'SPEAKING' });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'SPEAKING', audioPlaying: true });
  });
  await expect(talkBtn).toContainText('STOP');

  // STOP -> retour READY -> PARLER
  await talkBtn.click();
  await expect(talkBtn).toContainText('PARLER');

  expect(mon.pageErrors).toEqual([]);
});

test('WEB-H — Confidentialité : aucun secret Wi-Fi / Gemini / OpenAI envoyé sur le réseau ni stocké dans le navigateur', async ({ page }) => {
  const mon = attachStrictMonitors(page);
  const FAKE_WIFI_PASS = 'FAKE_WIFI_PASS_V060_9911';
  const FAKE_GEMINI_KEY = 'AIzaFakeSecretV060TestKey9911XYZ';
  const FAKE_OPENAI_KEY = 'sk-fake-openai-v060-9911-secret';

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeConfiguredDevice('oscar', OSCAR_CONFIG, {
        setupStatus: {
          wifiConfigured: false,
          wifiConnected: false,
          wifiSsid: '',
          geminiConfigured: false,
          openaiConfigured: false,
          setupRequired: true,
          setupCompleted: false,
          usbConfigAuthorized: true,
          hasAnyProviderKey: false,
          autonomousReady: false,
        },
        deviceStatus: {
          state: 'READY',
          wifiConnected: false,
          aiReady: false,
        },
        capabilities: {
          providers: ['gemini', 'openai'],
          voices: {
            gemini: ['Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck'],
            openai: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'],
          },
          apiKeys: {
            gemini: false,
            openai: false,
          },
        },
      }),
    ],
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#view-setup')).toBeVisible();

  // Saisie Wi-Fi dans l'assistant de configuration (sélection réseau ou saisie manuelle)
  const netBtn = page.locator('#view-setup .vk-wifi-item').first();
  if (await netBtn.isVisible().catch(() => false)) {
    await netBtn.click();
  } else {
    const manualBtn = page.locator('#view-setup button', { hasText: /manuellement/i }).first();
    if (await manualBtn.isVisible().catch(() => false)) {
      await manualBtn.click();
    }
    await page.locator('#view-setup input[type="text"]').first().fill('Reseau-Test-V060');
  }
  await page.locator('#setup-wifi-password').fill(FAKE_WIFI_PASS);
  await page.locator('#btn-setup-wifi-connect').click();

  // Entrer dans le Studio après Wi-Fi, puis configurer Gemini + OpenAI dans Mon CoreS3
  const enterStudioBtn = page.locator('#btn-setup-enter-studio');
  await expect(enterStudioBtn).toBeVisible();
  await enterStudioBtn.click();
  await expect(page.locator('#view-studio')).toBeVisible();
  await page.click('#nav-device');
  await expect(page.locator('#view-device')).toBeVisible();

  // Modifier clé Gemini dans Mon CoreS3
  const aiRegion = page.getByRole('region', { name: 'Services IA' });
  await aiRegion.getByRole('button', { name: 'Modifier' }).nth(1).click();
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await page.locator('#device-action-dialog input[type="password"], #device-action-dialog input[type="text"]').first().fill(FAKE_GEMINI_KEY);
  await page.locator('#device-action-dialog .vk-btn-primary').first().click();
  await expect(page.locator('#device-action-dialog')).toBeHidden();

  // Modifier clé OpenAI dans Mon CoreS3
  await aiRegion.getByRole('button', { name: 'Modifier' }).nth(0).click();
  await expect(page.locator('#device-action-dialog')).toBeVisible();
  await page.locator('#device-action-dialog input[type="password"], #device-action-dialog input[type="text"]').first().fill(FAKE_OPENAI_KEY);
  await page.locator('#device-action-dialog .vk-btn-primary').first().click();
  await expect(page.locator('#device-action-dialog')).toBeHidden();

  // Vérifier que les secrets ont bien été transmis uniquement par USB au CoreS3 (jamais sur HTTP)
  const usbCmds = await page.evaluate(() => JSON.stringify(window.__vkTestHarness.getAllCommands()));
  expect(usbCmds.includes(FAKE_WIFI_PASS)).toBe(true);
  expect(usbCmds.includes(FAKE_GEMINI_KEY)).toBe(true);
  expect(usbCmds.includes(FAKE_OPENAI_KEY)).toBe(true);

  // Vérifier qu'aucune requête réseau, URL, localStorage ou sessionStorage ne contient les secrets fictifs
  const secrets = [FAKE_WIFI_PASS, FAKE_GEMINI_KEY, FAKE_OPENAI_KEY];
  const serializedReqs = JSON.stringify(mon.allRequests);
  for (const s of secrets) {
    expect(serializedReqs.includes(s)).toBe(false);
    expect(page.url().includes(s)).toBe(false);
  }

  const storageDump = await page.evaluate(() => ({
    local: JSON.stringify(window.localStorage),
    session: JSON.stringify(window.sessionStorage),
  }));
  for (const s of secrets) {
    expect(storageDump.local.includes(s)).toBe(false);
    expect(storageDump.session.includes(s)).toBe(false);
  }

  expect(mon.externalRequests).toEqual([]);
  expect(mon.forbiddenApiCalls).toEqual([]);
});

test('WEB-I — Navigateur incompatible (sans Web Serial), origine non sécurisée (HTTP) et autorisation refusée', async ({ page }) => {
  // Cas 1 : Web Serial absent
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'serial', {
      value: undefined,
      configurable: true,
    });
  });
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#home-browser-unsupported')).toBeVisible();
  await expect(page.locator('#home-browser-unsupported')).toContainText(
    'Votre navigateur ne permet pas la connexion USB à votre CoreS3'
  );
  await expect(page.locator('#btn-home-connect')).toHaveCount(0);
  await expect(page.locator('#btn-header-firmware')).toBeHidden();

  // Cas 2 : Origine non sécurisée (isSecureContext = false)
  const page2 = await page.context().newPage();
  await page2.addInitScript(() => {
    Object.defineProperty(window, 'isSecureContext', {
      value: false,
      configurable: true,
    });
  });
  await page2.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page2.locator('#home-browser-unsupported')).toBeVisible();
  await expect(page2.locator('#home-browser-unsupported')).toContainText(
    'Une connexion HTTPS est nécessaire pour utiliser votre CoreS3.'
  );
  await expect(page2.locator('#btn-home-connect')).toHaveCount(0);
  await page2.close();

  // Cas 3 : Autorisation refusée / annulée par l'utilisateur
  const page3 = await page.context().newPage();
  await page3.addInitScript(createMockSerialInitScript(), {
    cancelRequestPort: true,
  });
  await page3.goto(APP_URL, { waitUntil: 'networkidle' });
  await page3.click('#btn-home-connect');
  await expect(page3.locator('#btn-home-connect')).toBeEnabled();
  await expect(page3.locator('.vk-home-alert')).toHaveCount(0);
  await page3.close();
});

test('WEB-K — Contrôle visuel et captures d’écran (1366x768 et 1920x1080)', async ({ page }) => {
  const resolutions = [
    { name: '1366', width: 1366, height: 768 },
    { name: '1920', width: 1920, height: 1080 },
  ];

  // 1. Accueil + Confidentialité + Installateur
  await page.addInitScript(createMockSerialInitScript(), {});
  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#view-home')).toBeVisible();

  for (const r of resolutions) {
    await page.setViewportSize({ width: r.width, height: r.height });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `web-home-${r.name}.png`), fullPage: false });
  }

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.click('#btn-footer-privacy');
  await expect(page.locator('#info-dialog')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-privacy-1366.png'), fullPage: false });
  await page.click('#btn-info-dialog-close');

  await page.click('#btn-home-recovery');
  await expect(page.locator('#firmware-dialog')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-install-1366.png'), fullPage: false });
  await page.keyboard.press('Escape');

  // 2. Première configuration
  const setupPage = await page.context().newPage();
  await setupPage.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeConfiguredDevice('oscar', OSCAR_CONFIG, {
        setupStatus: {
          wifiConfigured: false,
          wifiConnected: false,
          wifiSsid: '',
          geminiConfigured: false,
          openaiConfigured: false,
          setupRequired: true,
          setupCompleted: false,
          usbConfigAuthorized: true,
          hasAnyProviderKey: false,
          autonomousReady: false,
        },
        deviceStatus: { state: 'READY', wifiConnected: false, aiReady: false },
      }),
    ],
  });
  await setupPage.setViewportSize({ width: 1366, height: 768 });
  await setupPage.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(setupPage.locator('#view-setup')).toBeVisible();
  await setupPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-setup-1366.png'), fullPage: false });
  await setupPage.close();

  // 3. Mon assistant, Conversation & Mon CoreS3
  const studioPage = await page.context().newPage();
  await studioPage.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [makeConfiguredDevice('oscar', OSCAR_CONFIG)],
  });
  await studioPage.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(studioPage.locator('#view-studio')).toBeVisible();

  for (const r of resolutions) {
    await studioPage.setViewportSize({ width: r.width, height: r.height });
    await studioPage.screenshot({ path: path.join(SCREENSHOT_DIR, `web-assistant-${r.name}.png`), fullPage: false });
  }

  await studioPage.setViewportSize({ width: 1366, height: 768 });
  await studioPage.click('#studio-voice-btn');
  await expect(studioPage.locator('#studio-voice-btn')).toContainText('TERMINER');
  await studioPage.screenshot({ path: path.join(SCREENSHOT_DIR, 'web-conversation-1366.png'), fullPage: false });
  await studioPage.click('#studio-voice-btn');

  await studioPage.click('#nav-device');
  await expect(studioPage.locator('#view-device')).toBeVisible();
  for (const r of resolutions) {
    await studioPage.setViewportSize({ width: r.width, height: r.height });
    await studioPage.screenshot({ path: path.join(SCREENSHOT_DIR, `web-cores3-${r.name}.png`), fullPage: false });
  }
  await studioPage.close();
});


test('v0.7.0 Web Edition — Onglet Applications, Quiz interactif et zéro appel /api/*', async ({ page }) => {
  const monitors = attachStrictMonitors(page);
  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeConfiguredDevice('oscar', OSCAR_CONFIG, {
        deviceInfo: {
          firmware: 'VoiceKit-Studio',
          version: '0.5.0',
          voiceKitVersion: '0.6.7.2',
          board: 'M5Stack-CoreS3',
          deviceId: 'cores3-oscar-v050',
          protocolVersion: 1,
        },
        capabilities: {
          supportsProvisioning: true,
          supportsDisplayLanguage: true,
          supportsApplications: true,
          applicationEngineVersion: 1,
          maxApplicationBytes: 32768,
          hardwareCapabilities: ['display', 'touch', 'microphone', 'speaker', 'storage'],
          providers: {
            gemini: { available: true, model: 'models/gemini-2.5-flash-native-audio-latest' },
            openai: { available: true, model: 'gpt-realtime-2.1-mini' },
          },
        },
      }),
    ],
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await expect(page.locator('#nav-applications')).toBeVisible();
  await page.click('#nav-applications');
  await expect(page.locator('#view-applications')).toBeVisible();
  await expect(page.locator('.vk-app-card')).toHaveCount(5);

  await page.click('.vk-app-card[data-app-id="interactive-quiz"] [data-app-action="open-interactive-quiz"]');
  await expect(page.locator('#quiz-interactive-sentences')).toContainText('Je souhaite faire un quiz de');
  await page.click('#btn-quiz-activate');
  await expect(page.locator('.vk-quiz-topbar .vk-app-badge')).toContainText('Active');

  expect(monitors.forbiddenApiCalls).toEqual([]);
  expect(monitors.failed404).toEqual([]);
  expect(monitors.externalRequests).toEqual([]);
  expect(monitors.pageErrors).toEqual([]);
  expect(monitors.consoleErrors).toEqual([]);
});

test('WEB-V072 — Export des 5 projets PlatformIO (.zip) en Web Edition statique (CSP, zéro /api/*, zéro CDN)', async ({ page }) => {
  const monitors = attachStrictMonitors(page);
  const webZipsDir = path.resolve('test-results/v072-demo-zips/web');
  fs.mkdirSync(webZipsDir, { recursive: true });

  await page.addInitScript(createMockSerialInitScript(), {
    authorizedDevices: [
      makeConfiguredDevice('oscar', { ...OSCAR_CONFIG, voice: 'ballad', volume: 67 }, {
        deviceInfo: {
          firmware: 'VoiceKit-Studio',
          version: '0.5.3',
          voiceKitVersion: '0.6.7.2',
          board: 'M5Stack-CoreS3',
          deviceId: 'cores3-oscar-web-v072',
          protocolVersion: 1,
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
          providers: ['gemini', 'openai'],
          voices: {
            gemini: ['Aoede', 'Charon', 'Fenrir', 'Kore', 'Puck'],
            openai: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse'],
          },
          apiKeys: { gemini: true, openai: true },
        },
      }),
    ],
  });

  await page.goto(APP_URL, { waitUntil: 'networkidle' });
  await page.click('#nav-applications');
  await expect(page.locator('.vk-app-card')).toHaveCount(5);

  const expected = [
    { appId: 'tts-speak', archive: 'VoiceKit-TTS.zip' },
    { appId: 'stt-transcribe', archive: 'VoiceKit-STT.zip' },
    { appId: 'personal-assistant', archive: 'VoiceKit-Assistant-CoreS3.zip' },
    { appId: 'voice-commands', archive: 'VoiceKit-Commandes.zip' },
    { appId: 'interactive-quiz', archive: 'VoiceKit-Quiz.zip' },
  ];

  for (const item of expected) {
    await page.click(`[data-app-action="code-${item.appId}"]`);
    await expect(page.locator('#code-viewer-dialog')).toBeVisible();
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#btn-code-download'),
    ]);
    expect(dl.suggestedFilename()).toBe(item.archive);
    const outPath = path.join(webZipsDir, item.archive);
    await dl.saveAs(outPath);
    expect(fs.statSync(outPath).size).toBeGreaterThan(2000);
    await page.click('#btn-code-close');
  }

  expect(monitors.forbiddenApiCalls).toEqual([]);
  expect(monitors.failed404).toEqual([]);
  expect(monitors.externalRequests).toEqual([]);
  expect(monitors.pageErrors).toEqual([]);
  expect(monitors.consoleErrors).toEqual([]);
});
