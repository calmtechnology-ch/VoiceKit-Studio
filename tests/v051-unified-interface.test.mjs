import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  APP_VERSION,
  APP_VIEWS,
  DETECTION_CASES,
  resolveAppView,
} from '../public/js/views/viewRouter.js';
import { formatWifiReceptionSentence } from '../public/js/views/deviceView.js';

test('v0.5.1 — Navigation entre Mon assistant et Mon CoreS3 préservée lors des événements USB', () => {
  const baseState = {
    connectionState: 'connected',
    deviceLoadState: 'ready',
    deviceInfo: { firmware: 'VoiceKit-Studio', version: '0.4.0', protocolVersion: 1 },
    capabilities: { supportsProvisioning: true },
    setupStatus: {
      wifiConfigured: true,
      wifiConnected: true,
      wifiSsid: 'Box_W7-096603',
      geminiKeyAvailable: false,
      openaiKeyAvailable: true,
    },
    deviceStatus: { state: 'READY', wifiConnected: true, provider: 'openai' },
  };

  // Par défaut après connexion : Mon assistant
  const defaultRoute = resolveAppView(baseState);
  assert.equal(defaultRoute.view, APP_VIEWS.STUDIO);
  assert.equal(defaultRoute.detectionCase, DETECTION_CASES.CASE_D_READY);

  // Après clic sur Mon CoreS3 : reste sur Mon CoreS3
  const deviceRoute = resolveAppView({ ...baseState, connectedView: APP_VIEWS.DEVICE });
  assert.equal(deviceRoute.view, APP_VIEWS.DEVICE);
  assert.equal(deviceRoute.detectionCase, DETECTION_CASES.CASE_D_READY);

  // Même en cas d'événement USB (ex. perte Wi-Fi temporaire CAS E), la vue choisie est conservée
  const deviceWifiIssueRoute = resolveAppView({
    ...baseState,
    connectedView: APP_VIEWS.DEVICE,
    deviceStatus: { state: 'READY', wifiConnected: false, provider: 'openai' },
  });
  assert.equal(deviceWifiIssueRoute.view, APP_VIEWS.DEVICE);
  assert.equal(deviceWifiIssueRoute.detectionCase, DETECTION_CASES.CASE_E_CONNECTION_ISSUE);

  // Si déconnecté -> retour à Accueil
  const disconnectedRoute = resolveAppView({
    ...baseState,
    connectionState: 'disconnected',
    connectedView: APP_VIEWS.DEVICE,
  });
  assert.equal(disconnectedRoute.view, APP_VIEWS.HOME);
});

test('v0.5.1 — Formulation naturelle de la qualité de réception Wi-Fi sans dBm', () => {
  assert.equal(formatWifiReceptionSentence(-48, true), 'La réception est excellente.');
  assert.equal(formatWifiReceptionSentence(-62, true), 'La réception est bonne.');
  assert.equal(formatWifiReceptionSentence(-72, true), 'La réception est moyenne.');
  assert.equal(formatWifiReceptionSentence(-85, true), 'La réception est faible.');
  assert.equal(formatWifiReceptionSentence(-50, false), 'Le Wi-Fi est actuellement hors ligne.');
  assert.equal(formatWifiReceptionSentence(-48, true).includes('dBm'), false);
});

test('v0.5.1 — Cohérence de version et absence de fenêtre modale Paramètres avancés', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const html = fs.readFileSync(path.resolve('public/index.html'), 'utf8');

  const displayVersion = pkg.version.replace(/[+-]/g, '.');
  assert.equal(APP_VERSION, displayVersion);
  assert.match(html, new RegExp(`VoiceKit Studio v${APP_VERSION.replace(/\./g, '\\.')}`));
  assert.equal(html.includes('btn-advanced-settings'), false);
  assert.equal(html.includes('advanced-settings-dialog'), false);
  assert.match(html, /id="nav-assistant"/);
  assert.match(html, /id="nav-device"/);
  assert.match(html, /id="view-device"/);
});
