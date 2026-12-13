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

function buildCoreS3Illustration() {
  const frame = el('div', 'vk-home-device');
  frame.setAttribute('aria-hidden', 'true');

  const screen = el('div', 'vk-home-device-screen');
  const wave = el('div', 'vk-wave vk-home-wave');
  for (const h of [10, 18, 28, 38, 22, 32, 16, 10]) {
    const bar = document.createElement('i');
    bar.style.height = `${h}px`;
    wave.appendChild(bar);
  }
  const label = el('span', 'vk-home-device-label', 'CoreS3');
  screen.append(wave, label);

  const dots = el('div', 'vk-home-device-dots');
  dots.append(el('span'), el('span'), el('span'));

  frame.append(screen, dots);
  return frame;
}

export function createHomeView({ container, actions }) {
  function render(state, route) {
    if (!container) return;
    container.replaceChildren();

    const connecting = state.connectionState === 'connecting';
    const isFlashing = Boolean(state.flashingActive);
    const detectionCase = route?.detectionCase || DETECTION_CASES.DISCONNECTED;
    const issue = route?.issue || null;

    const card = el('section', 'vk-home-hero');
    card.setAttribute('aria-label', 'Bienvenue dans VoiceKit Studio');

    const visual = buildCoreS3Illustration();
    const content = el('div', 'vk-home-copy');

    const title = el('h1', 'vk-home-title', 'VoiceKit Studio');
    const subtitle = el('p', 'vk-home-subtitle', 'Créez votre assistant vocal.');
    const desc = el(
      'p',
      'vk-home-desc',
      'Branchez votre CoreS3 à votre ordinateur pour commencer.'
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

    // Alerte contextuelle si navigateur non supporté ou erreur de détection (CAS A / CAS B / Port occupé)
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

    // Accès discret à l'installation / récupération du firmware
    const recoveryRow = el('div', 'vk-home-subtle');
    const recoveryLink = el('button', 'vk-link-subtle', 'Installer ou récupérer VoiceKit sur mon CoreS3');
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
