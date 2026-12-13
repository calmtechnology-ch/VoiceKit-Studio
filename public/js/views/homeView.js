/**
 * Vue Accueil — VoiceKit Studio v0.5.0.
 * Affichée lorsque le CoreS3 est déconnecté ou qu'une détection CAS A / CAS B
 * demande une action (réessayer, installer VoiceKit ou mettre à jour).
 *
 * Principes :
 * - Interface épurée, une seule action principale : [ Connecter mon CoreS3 ]
 * - Représentation élégante du CoreS3
 * - Accès discret à l'installation / récupération du firmware
 * - Aucun réglage, aucun profil, aucun diagnostic technique ni bouton indisponible
 */

import { getFriendlyConnectionError } from '../errors/userMessages.js';
import { DETECTION_CASES } from './viewRouter.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function buildCoreS3Illustration({ loading = false } = {}) {
  const frame = el('div', loading ? 'vk-home-device is-loading' : 'vk-home-device');
  frame.setAttribute('aria-hidden', 'true');

  const sensorBar = el('div', 'vk-home-device-top');
  sensorBar.appendChild(el('span', 'vk-home-device-cam'));

  const screen = el('div', 'vk-home-device-screen');
  const wave = el('div', 'vk-wave vk-home-wave');
  for (const h of [9, 17, 27, 36, 21, 30, 15, 9]) {
    const bar = document.createElement('i');
    bar.style.height = `${h}px`;
    wave.appendChild(bar);
  }
  const label = el('span', 'vk-home-device-label', loading ? 'Lecture…' : 'M5Stack CoreS3');
  screen.append(wave, label);

  frame.append(sensorBar, screen);
  return frame;
}

export function createHomeView({ container, actions }) {
  function render(state, route) {
    if (!container) return;
    container.replaceChildren();

    const connecting = state.connectionState === 'connecting';
    const isReadingDevice = route?.detectionCase === DETECTION_CASES.LOADING;
    const isFlashing = Boolean(state.flashingActive);
    const detectionCase = route?.detectionCase || DETECTION_CASES.DISCONNECTED;
    const issue = route?.issue || null;

    const card = el('section', 'vk-home-hero');
    card.setAttribute('aria-label', 'Bienvenue dans VoiceKit Studio');

    const visual = buildCoreS3Illustration({ loading: connecting || isReadingDevice });
    const content = el('div', 'vk-home-copy');

    if (isReadingDevice) {
      const title = el('h1', 'vk-home-title', 'VoiceKit Studio');
      const status = el('p', 'vk-home-loading-status', 'Lecture de votre CoreS3…');
      status.id = 'home-loading-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      const hint = el(
        'p',
        'vk-home-desc',
        'Vérification de votre appareil et récupération de vos réglages.'
      );
      content.append(title, status, hint);
      card.append(visual, content);
      container.appendChild(card);
      return;
    }

    const title = el('h1', 'vk-home-title', 'VoiceKit Studio');
    const subtitle = el('p', 'vk-home-subtitle', 'Créez votre assistant vocal.');
    const desc = el(
      'p',
      'vk-home-desc',
      'Branchez votre CoreS3 pour commencer.'
    );

    content.append(title, subtitle, desc);

    // Action principale unique
    const actionsRow = el('div', 'vk-home-actions');
    const connectBtn = el(
      'button',
      'vk-btn-primary vk-btn-lg',
      connecting
        ? 'Connexion en cours…'
        : isFlashing
        ? 'Installation en cours…'
        : 'Connecter mon CoreS3'
    );
    connectBtn.type = 'button';
    connectBtn.id = 'btn-home-connect';
    connectBtn.disabled = connecting || isFlashing || !state.webSerialSupported;
    connectBtn.addEventListener('click', () => actions.connect());
    actionsRow.appendChild(connectBtn);
    content.appendChild(actionsRow);

    // Alerte contextuelle si navigateur non supporté ou erreur de détection (CAS A / CAS B / Port occupé / Lecture)
    if (!state.webSerialSupported) {
      const alert = el('div', 'vk-home-alert is-warn');
      alert.setAttribute('role', 'alert');
      const friendly = getFriendlyConnectionError('WEB_SERIAL_UNAVAILABLE');
      alert.append(
        el('strong', 'vk-home-alert-title', friendly.title),
        el('p', 'vk-home-alert-msg', friendly.message)
      );
      content.appendChild(alert);
    } else if (issue && issue.code && issue.code !== 'USER_CANCELLED') {
      const friendly = getFriendlyConnectionError(issue.code, issue.message);
      const isIncompatible = detectionCase === DETECTION_CASES.CASE_B_INCOMPATIBLE_FIRMWARE;
      const alert = el('div', isIncompatible ? 'vk-home-alert is-warn' : 'vk-home-alert');
      alert.setAttribute('role', 'alert');
      alert.append(
        el('strong', 'vk-home-alert-title', friendly.title),
        el('p', 'vk-home-alert-msg', friendly.message)
      );

      const alertActions = el('div', 'vk-home-alert-actions');
      if (friendly.actionLabel) {
        const primary = el('button', 'vk-btn-primary vk-btn-sm', friendly.actionLabel);
        primary.type = 'button';
        primary.addEventListener('click', () => {
          if (friendly.actionType === 'open_install') {
            actions.openFirmwareInstaller();
          } else if (friendly.actionType === 'retry_read' && typeof actions.retryRead === 'function') {
            actions.retryRead();
          } else {
            actions.connect();
          }
        });
        alertActions.appendChild(primary);
      }
      if (friendly.secondaryLabel) {
        const secondary = el('button', 'vk-btn-ghost vk-btn-sm', friendly.secondaryLabel);
        secondary.type = 'button';
        secondary.addEventListener('click', () => {
          if (friendly.secondaryType === 'open_install') {
            actions.openFirmwareInstaller();
          }
        });
        alertActions.appendChild(secondary);
      }
      if (alertActions.childElementCount > 0) {
        alert.appendChild(alertActions);
      }
      content.appendChild(alert);
    }

    // Accès secondaire discret à l'installation / récupération du firmware
    const recoveryRow = el('div', 'vk-home-subtle');
    const recoveryLink = el('button', 'vk-link-subtle', 'Installer ou récupérer VoiceKit');
    recoveryLink.type = 'button';
    recoveryLink.id = 'btn-home-recovery';
    recoveryLink.addEventListener('click', () => actions.openFirmwareInstaller());
    recoveryRow.appendChild(recoveryLink);
    content.appendChild(recoveryRow);

    card.append(visual, content);
    container.appendChild(card);
  }

  return { render };
}
