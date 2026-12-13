import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { createMockSerialInitScript } from './mockSerialHarness.js';

const SCREENSHOT_DIR = path.resolve('tests/e2e/screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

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

async function connectConfiguredDevice(page, opts = {}) {
  await page.addInitScript(createMockSerialInitScript(), opts);
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase .vk-field').first()).toBeVisible();
}

test('TEST-A — Affichage complet du Studio après connexion à un CoreS3 configuré', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {
    activeConfig: {
      schemaVersion: 1,
      profileName: 'Oscar',
      assistantName: 'Oscar',
      role: 'Assistant personnel francophone',
      provider: 'gemini',
      language: 'fr-FR',
      voice: 'Kore',
      style: 'natural',
      tone: 'warm',
      accent: '',
      responseLength: 'short',
      volume: 60,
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
    },
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  // Sur l'accueil, les pastilles de statut et la navigation principale doivent être masquées
  await expect(page.locator('#header-status-group')).toBeHidden();
  await expect(page.locator('#header-nav')).toBeHidden();
  await expect(page.locator('#nav-device-update-dot')).toBeHidden();

  await page.click('#btn-home-connect');
  await expect(page.locator('#view-studio')).toBeVisible();

  // Présence des phrases interactives et des valeurs réelles du CoreS3
  const phrase = page.locator('#studio-phrase');
  await expect(phrase).toContainText("Mon assistant s'appelle Oscar.");
  await expect(phrase).toContainText('Il utilise Gemini et me répond en français (France)');
  await expect(phrase).toContainText('avec la voix Kore');
  await expect(phrase).toContainText('Son volume est réglé à 60 %.');
  await expect(phrase).toContainText('Il est amical et concis.');
  await expect(phrase).toContainText('Instructions personnalisées.');

  // Présence de tous les champs modifiables .vk-field
  const fields = page.locator('#studio-phrase .vk-field');
  await expect(fields).toHaveCount(8);

  // Absence absolue du bandeau orange vide
  await expect(page.locator('.vk-studio-issue')).toBeHidden();

  // Bouton PARLER correctement initialisé
  const voiceBtn = page.locator('#studio-voice-btn');
  await expect(voiceBtn).toBeVisible();
  await expect(voiceBtn).toHaveText('🎙 PARLER');
  await expect(voiceBtn).toHaveAttribute('data-tone', 'green');
  await expect(voiceBtn).toHaveAttribute('data-ctx-action', 'start_capture');
  await expect(voiceBtn).toBeEnabled();

  // Pastilles de statut visibles dans l'en-tête une fois connecté
  await expect(page.locator('#header-status-group')).toBeVisible();
  await expect(page.locator('#status-usb')).toHaveText('CoreS3 connecté');
  await expect(page.locator('#status-wifi')).toHaveText('Wi-Fi connecté');

  guard.assertClean();
});

test('TEST-B — Édition réelle de tous les paramètres interactifs du Studio', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectConfiguredDevice(page);

  // 1. Nom
  await page.locator('.vk-field[data-field="assistantName"]').click();
  await expect(page.locator('#simple-field-dialog')).toBeVisible();
  await page.locator('#simple-field-dialog input.vk-text-input').fill('Léo');
  await page.locator('#simple-field-dialog button[type="submit"]').click();
  await expect(page.locator('.vk-field[data-field="assistantName"]')).toHaveText('Léo');

  // 2. Fournisseur (Gemini -> OpenAI)
  await page.locator('.vk-field[data-field="provider"]').click();
  await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: 'OpenAI' }).click();
  await expect(page.locator('.vk-field[data-field="provider"]')).toHaveText('OpenAI');
  // Voix adaptée automatiquement à une voix OpenAI compatible
  await expect(page.locator('.vk-field[data-field="voice"]')).toHaveText('Alloy');

  // 3. Langue
  await page.locator('.vk-field[data-field="language"]').click();
  await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: 'français (Suisse)' }).click();
  await expect(page.locator('.vk-field[data-field="language"]')).toHaveText('français (Suisse)');

  // 4. Voix
  await page.locator('.vk-field[data-field="voice"]').click();
  await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: 'Coral' }).click();
  await expect(page.locator('.vk-field[data-field="voice"]')).toHaveText('Coral');

  // 5. Volume
  await page.locator('.vk-field[data-field="volume"]').click();
  const rangeInput = page.locator('#simple-field-dialog input.vk-range-input');
  await rangeInput.fill('75');
  await page.locator('#simple-field-dialog button[type="submit"]').click();
  await expect(page.locator('.vk-field[data-field="volume"]')).toHaveText('75 %');

  // 6. Personnalité (tone)
  await page.locator('.vk-field[data-field="tone"]').click();
  await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: 'calme' }).click();
  await expect(page.locator('.vk-field[data-field="tone"]')).toHaveText('calme');

  // 7. Longueur des réponses
  await page.locator('.vk-field[data-field="responseLength"]').click();
  await page.locator('#simple-field-dialog .vk-dialog-option', { hasText: 'détaillées' }).click();
  await expect(page.locator('.vk-field[data-field="responseLength"]')).toHaveText('détaillé');

  // 8. Instructions personnalisées
  await page.locator('.vk-field[data-field="systemPrompt"]').click();
  await page.locator('#simple-field-dialog textarea.vk-textarea-input').fill("Tu t'appelles Léo. Tu réponds calmement.");
  await page.locator('#simple-field-dialog button[type="submit"]').click();

  // Prévisualisation vocale (icône haut-parleur)
  await page.locator('button[data-inline-action="preview-voice"]').click();
  await expect
    .poll(async () => {
      const cmds = await page.evaluate(() => window.__vkTestHarness.getCommands().map((c) => c.cmd));
      return cmds.includes('test_voice');
    })
    .toBe(true);

  guard.assertClean();
});

test('TEST-C — Cycle complet de conversation, annulation, interruption, erreur IA et perte Wi-Fi', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectConfiguredDevice(page);

  const voiceBtn = page.locator('#studio-voice-btn');
  const voiceStatus = page.locator('#studio-voice-status');

  // READY -> clic PARLER -> LISTENING
  await expect(voiceBtn).toHaveText('🎙 PARLER');
  await voiceBtn.click();
  await expect(voiceBtn).toHaveText('TERMINER');
  await expect(voiceStatus).toHaveText('Je vous écoute…');
  await expect(page.locator('#view-studio')).toBeVisible();

  // LISTENING -> clic TERMINER -> PROCESSING
  await voiceBtn.click();
  await expect(voiceBtn).toHaveText('ANNULER');
  await expect(voiceStatus).toHaveText('Je réfléchis…');
  await expect(page.locator('#view-studio')).toBeVisible();

  // PROCESSING -> CoreS3 passe en SPEAKING
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'SPEAKING', audioPlaying: true });
    window.__vkTestHarness.emitEvent('audio_started', { state: 'SPEAKING' });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'SPEAKING', audioPlaying: true });
  });
  await expect(voiceBtn).toHaveText('STOP');
  await expect(voiceStatus).toHaveText('Réponse en cours…');
  await expect(page.locator('#view-studio')).toBeVisible();

  // Fin de réponse normale -> READY
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'READY', audioPlaying: false });
    window.__vkTestHarness.emitEvent('audio_finished', { state: 'READY' });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'READY', audioPlaying: false });
  });
  await expect(voiceBtn).toHaveText('🎙 PARLER');
  await expect(voiceStatus).toHaveText('Prêt');
  await expect(page.locator('#view-studio')).toBeVisible();

  // Interruption pendant SPEAKING -> STOP
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'SPEAKING', audioPlaying: true });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'SPEAKING', audioPlaying: true });
  });
  await expect(voiceBtn).toHaveText('STOP');
  await voiceBtn.click();
  await expect(voiceBtn).toHaveText('🎙 PARLER');
  await expect(page.locator('#view-studio')).toBeVisible();

  // Erreur fournisseur IA -> affichée dans le Studio, JAMAIS retour à l'accueil
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'ERROR', lastError: 'Service vocal temporairement indisponible.' });
    window.__vkTestHarness.emitEvent('error', { code: 'AI_ERROR', message: 'Service vocal temporairement indisponible.' });
    window.__vkTestHarness.emitEvent('status_changed', {
      state: 'ERROR',
      lastError: 'Service vocal temporairement indisponible.',
    });
  });
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#view-home')).toBeHidden();
  await expect(page.locator('.vk-studio-issue')).toBeVisible();
  await expect(page.locator('.vk-studio-issue')).toContainText('Service vocal temporairement indisponible.');

  // Retour à READY -> bandeau masqué
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ state: 'READY', lastError: '' });
    window.__vkTestHarness.emitEvent('status_changed', { state: 'READY', lastError: '' });
  });
  await expect(page.locator('.vk-studio-issue')).toBeHidden();

  // Perte temporaire du Wi-Fi -> reste dans Studio, bandeau + en-tête cohérents
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ wifiConnected: false });
    window.__vkTestHarness.emitEvent('wifi_changed', { connected: false, rssiDbm: 0 });
  });
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#status-wifi')).toHaveText('Wi-Fi hors ligne');
  await expect(page.locator('.vk-studio-issue')).toBeVisible();

  // Rétablissement Wi-Fi -> bandeau disparaît, en-tête cohérent
  await page.evaluate(() => {
    window.__vkTestHarness.setDeviceStatus({ wifiConnected: true, rssiDbm: -50 });
    window.__vkTestHarness.emitEvent('wifi_changed', { connected: true, rssiDbm: -50 });
  });
  await expect(page.locator('#status-wifi')).toHaveText('Wi-Fi connecté');
  await expect(page.locator('.vk-studio-issue')).toBeHidden();

  guard.assertClean();
});

test('TEST-D — Exception applicative dans un callback événementiel ne ferme pas la connexion série', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await page.goto('/', { waitUntil: 'networkidle' });

  const result = await page.evaluate(async () => {
    const { createSerialClient } = await import('/js/serialClient.js');

    let controller = null;
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let rx = '';
    const port = {
      async open() {
        this.readable = new ReadableStream({
          start(c) {
            controller = c;
          },
        });
        this.writable = new WritableStream({
          write(chunk) {
            rx += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
            let nl = rx.indexOf('\n');
            while (nl >= 0) {
              const line = rx.slice(0, nl).trim();
              rx = rx.slice(nl + 1);
              if (line.startsWith('{')) {
                const req = JSON.parse(line);
                if (req.cmd === 'hello') {
                  controller.enqueue(
                    encoder.encode(
                      `\n${JSON.stringify({
                        v: 1,
                        id: req.id,
                        ok: true,
                        cmd: 'hello',
                        data: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
                      })}\n`
                    )
                  );
                }
              }
              nl = rx.indexOf('\n');
            }
          },
        });
      },
      async close() {
        try {
          controller?.close();
        } catch {
          // ignore
        }
      },
    };

    const callbackErrors = [];
    const receivedEvents = [];
    const disconnectReasons = [];

    const client = createSerialClient({
      serialApi: { requestPort: async () => port },
      onConnectionChange: (info) => {
        if (info.reason) disconnectReasons.push(info.reason);
      },
      onCallbackError: (errInfo) => callbackErrors.push(errInfo),
      onEvent: (ev, data) => {
        if (ev === 'faulty_event') {
          throw new Error('Crash volontaire dans callback');
        }
        receivedEvents.push({ ev, data });
      },
    });

    await client.connect();
    controller.enqueue(encoder.encode(`\n${JSON.stringify({ v: 1, ev: 'faulty_event', data: {} })}\n`));
    controller.enqueue(encoder.encode(`\n${JSON.stringify({ v: 1, ev: 'status_changed', data: { state: 'SPEAKING' } })}\n`));
    await new Promise((r) => setTimeout(r, 60));

    const connectedAfter = client.isConnected();
    await client.disconnect();

    return { connectedAfter, callbackErrors, receivedEvents, disconnectReasons };
  });

  expect(result.connectedAfter).toBe(true);
  expect(result.callbackErrors.length).toBe(1);
  expect(result.callbackErrors[0].message).toContain('Crash volontaire dans callback');
  expect(result.receivedEvents).toEqual([{ ev: 'status_changed', data: { state: 'SPEAKING' } }]);
  expect(result.disconnectReasons).not.toContain('unplugged');

  guard.assertClean();
});

test('TEST-E — Débranchement USB réel simulé ramène proprement à l’accueil', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectConfiguredDevice(page);

  await expect(page.locator('#view-studio')).toBeVisible();
  await page.evaluate(() => window.__vkTestHarness.simulateUnplug());

  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#view-studio')).toBeHidden();
  await expect(page.locator('#header-status-group')).toBeHidden();
  await expect(page.locator('#btn-home-connect')).toBeVisible();

  guard.assertClean();
});

test('TEST-F — Connexion progressive : jamais de flash Configuration et reprise propre en cas d’échec de lecture', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {
    commandDelays: {
      get_capabilities: 180,
      get_status: 260,
      get_config: 340,
      get_setup_status: 420,
    },
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  // Installer un observateur qui échoue si #view-setup devient jamais visible
  await page.evaluate(() => {
    window.__setupWasEverVisible = false;
    const setupEl = document.getElementById('view-setup');
    const obs = new MutationObserver(() => {
      if (setupEl && !setupEl.hidden) {
        window.__setupWasEverVisible = true;
      }
    });
    obs.observe(setupEl, { attributes: true, attributeFilter: ['hidden'] });
  });

  await page.click('#btn-home-connect');

  // L'état transitoire de lecture doit s'afficher
  await expect(page.locator('#home-loading-status')).toHaveText(/Lecture de votre (CoreS3|configuration)…/);

  // Puis transition directe vers le Studio
  await expect(page.locator('#view-studio')).toBeVisible();
  const setupFlashed = await page.evaluate(() => window.__setupWasEverVisible);
  expect(setupFlashed).toBe(false);

  guard.assertClean();
});

test('TEST-F2 — Échec de lecture initiale affiche Réessayer sans proposer de réinstallation firmware', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  await page.addInitScript(createMockSerialInitScript(), {
    failCommands: {
      get_config: { once: true, error: 'READ_ERROR', message: 'Lecture temporairement impossible.' },
    },
  });

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.click('#btn-home-connect');

  // Doit afficher l'erreur de lecture avec Réessayer, sans passer au Studio ni proposer d'installer le firmware dans l'alerte
  const alert = page.locator('.vk-home-alert');
  await expect(alert).toBeVisible();
  await expect(alert).toContainText('Lecture de votre CoreS3 impossible');
  await expect(alert.locator('button', { hasText: 'Réessayer' })).toBeVisible();
  await expect(alert.locator('button', { hasText: 'Installer VoiceKit' })).toHaveCount(0);
  await expect(page.locator('#view-studio')).toBeHidden();

  // Clic sur Réessayer -> réussit et ouvre le Studio
  await alert.locator('button', { hasText: 'Réessayer' }).click();
  await expect(page.locator('#view-studio')).toBeVisible();
  await expect(page.locator('#studio-phrase .vk-field')).toHaveCount(8);

  guard.assertClean();
});

test('TEST-G — Sauvegarde automatique, confirmation réelle et gestion d’échec avec Réessayer', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);
  await connectConfiguredDevice(page);

  const autoSaveEl = page.locator('#studio-autosave-status');

  // 1. Modification réussie : apply -> temporisation -> save -> confirmation réelle
  await page.locator('.vk-field[data-field="volume"]').click();
  await page.locator('#simple-field-dialog input.vk-range-input').fill('70');
  await page.locator('#simple-field-dialog button[type="submit"]').click();

  await expect(autoSaveEl).toContainText('✓ Modifications enregistrées', { timeout: 6000 });

  // 2. Forcer un échec de save_config -> ne jamais annoncer enregistré, proposer Réessayer
  await page.evaluate(() => {
    window.__vkTestHarness.setFailCommand('save_config', {
      error: 'NVS_WRITE_FAILED',
      message: 'Écriture NVS impossible.',
    });
  });

  await page.locator('.vk-field[data-field="volume"]').click();
  await page.locator('#simple-field-dialog input.vk-range-input').fill('80');
  await page.locator('#simple-field-dialog button[type="submit"]').click();

  await expect(autoSaveEl).toContainText("Échec de l'enregistrement", { timeout: 6000 });
  await expect(autoSaveEl.locator('button', { hasText: 'Réessayer' })).toBeVisible();

  // 3. Lever l'échec et cliquer sur Réessayer -> confirmation réelle
  await page.evaluate(() => {
    window.__vkTestHarness.setFailCommand('save_config', null);
  });
  await autoSaveEl.locator('button', { hasText: 'Réessayer' }).click();
  await expect(autoSaveEl).toContainText('✓ Modifications enregistrées', { timeout: 6000 });

  guard.assertClean();
});

test('TEST-H — Contrôle visuel et captures d’écran (1366x768 et 1920x1080)', async ({ page }) => {
  const guard = attachStrictErrorGuards(page);

  async function assertLayoutHealthy() {
    const metrics = await page.evaluate(() => {
      const hiddenLeaks = [];
      for (const el of document.querySelectorAll('[hidden]')) {
        const cs = getComputedStyle(el);
        if (cs.display !== 'none') {
          hiddenLeaks.push(el.id || el.className || el.tagName);
        }
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hiddenLeaks,
      };
    });
    expect(metrics.scrollWidth, 'Aucun débordement horizontal toléré').toBeLessThanOrEqual(metrics.clientWidth);
    expect(metrics.hiddenLeaks, `Éléments [hidden] visibles: ${metrics.hiddenLeaks.join(', ')}`).toEqual([]);
  }

  for (const vp of [
    { width: 1366, height: 768, tag: '1366' },
    { width: 1920, height: 1080, tag: '1920' },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // 1. Accueil
    await page.addInitScript(createMockSerialInitScript(), {});
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('#view-home')).toBeVisible();
    await assertLayoutHealthy();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `after-home-${vp.tag}.png`), fullPage: true });

    // 2. Studio (prêt)
    await page.click('#btn-home-connect');
    await expect(page.locator('#view-studio')).toBeVisible();
    await expect(page.locator('#studio-phrase .vk-field')).toHaveCount(8);
    await assertLayoutHealthy();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `after-studio-${vp.tag}.png`), fullPage: true });

    // 3. Studio en conversation (LISTENING)
    await page.click('#studio-voice-btn');
    await expect(page.locator('#studio-voice-btn')).toHaveText('TERMINER');
    await assertLayoutHealthy();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `after-studio-talking-${vp.tag}.png`), fullPage: true });
  }

  // 4. Configuration (CoreS3 sans Wi-Fi / IA) aux deux résolutions
  for (const vp of [
    { width: 1366, height: 768, tag: '1366' },
    { width: 1920, height: 1080, tag: '1920' },
  ]) {
    const setupPage = await page.context().newPage();
    const setupGuard = attachStrictErrorGuards(setupPage);
    await setupPage.setViewportSize({ width: vp.width, height: vp.height });
    await setupPage.addInitScript(createMockSerialInitScript(), {
      setupStatus: {
        wifiConfigured: false,
        wifiConnected: false,
        wifiSsid: '',
        geminiKeyAvailable: false,
        openaiKeyAvailable: false,
        usbSetupAuthorized: true,
      },
      deviceStatus: {
        state: 'OFFLINE',
        wifiConnected: false,
        wifiConfigured: false,
        geminiKeyAvailable: false,
        openaiKeyAvailable: false,
      },
    });
    await setupPage.goto('/', { waitUntil: 'networkidle' });
    await setupPage.click('#btn-home-connect');
    await expect(setupPage.locator('#view-setup')).toBeVisible();
    await setupPage.waitForTimeout(150);
    await setupPage.screenshot({ path: path.join(SCREENSHOT_DIR, `after-setup-${vp.tag}.png`), fullPage: true });
    setupGuard.assertClean();
    await setupPage.close();
  }

  guard.assertClean();
});
