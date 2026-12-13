/**
 * Vue « Mon assistant » — VoiceKit Studio v0.5.1.
 *
 * - Disposition équilibrée en deux colonnes sur ordinateur (~60 % phrases / ~40 % CoreS3 + PARLER)
 * - Phrases interactives épurées sur un seul écran (aucun onglet technique)
 * - Représentation graphique sobre et fidèle du M5Stack CoreS3 (écran 4:3, boîtier sombre, SVG local)
 * - Bouton principal [ PARLER ] / [ TERMINER ] / [ ANNULER ] / [ STOP ] sous le CoreS3
 * - Sauvegarde automatique discrète sous les phrases interactives
 * - Bandeau CAS E ciblé en cas de problème réseau ou de service temporaire
 */

import { getContextualButtonSpec, normalizeProvider } from '../configuration.js';
import { getFriendlyAutoSaveStatus, getFriendlyVoiceStateLabel } from '../errors/userMessages.js';
import {
  applyProviderSwitch,
  formatLanguageSentence,
  formatProviderName,
  formatToneLabel,
  formatVoiceDisplayName,
  resolveCapabilities,
} from '../simple/capabilityResolver.js';
import { ensureWaveBars } from '../simple/livePanel.js';
import { LENGTH_OPTIONS, TONE_OPTIONS } from '../simple/sentenceDefinitions.js';
import { renderSentence } from '../simple/sentenceRenderer.js';
import { DETECTION_CASES } from './viewRouter.js';

const DEVICE_WAVE_HEIGHTS = [9, 18, 30, 15, 38, 44, 24, 14, 34, 20, 11];
const SVG_NS = 'http://www.w3.org/2000/svg';

const LENGTH_ADJECTIVES = Object.freeze({
  short: 'concis',
  medium: 'équilibré',
  detailed: 'détaillé',
});

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function createCoreS3BezelSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 280 216');
  svg.setAttribute('class', 'vk-cores3-frame-svg');
  svg.setAttribute('aria-hidden', 'true');

  // Boîtier externe sobre
  const outer = document.createElementNS(SVG_NS, 'rect');
  outer.setAttribute('x', '2');
  outer.setAttribute('y', '2');
  outer.setAttribute('width', '276');
  outer.setAttribute('height', '212');
  outer.setAttribute('rx', '20');
  outer.setAttribute('fill', 'none');
  outer.setAttribute('stroke', 'rgba(255,255,255,0.14)');
  outer.setAttribute('stroke-width', '1.5');
  svg.appendChild(outer);

  // Capteur caméra / proximité discret en haut du cadre (fidèle au CoreS3 réel)
  const camOuter = document.createElementNS(SVG_NS, 'circle');
  camOuter.setAttribute('cx', '140');
  camOuter.setAttribute('cy', '12');
  camOuter.setAttribute('r', '3.6');
  camOuter.setAttribute('fill', '#070c0f');
  camOuter.setAttribute('stroke', 'rgba(255,255,255,0.2)');
  camOuter.setAttribute('stroke-width', '1');
  svg.appendChild(camOuter);

  const camLens = document.createElementNS(SVG_NS, 'circle');
  camLens.setAttribute('cx', '140');
  camLens.setAttribute('cy', '12');
  camLens.setAttribute('r', '1.3');
  camLens.setAttribute('fill', '#2a4a52');
  svg.appendChild(camLens);

  // Deux micro-orifices discrets de part et d'autre (double micro ES7210)
  for (const cx of [118, 162]) {
    const mic = document.createElementNS(SVG_NS, 'circle');
    mic.setAttribute('cx', String(cx));
    mic.setAttribute('cy', '12');
    mic.setAttribute('r', '1.2');
    mic.setAttribute('fill', 'rgba(255,255,255,0.2)');
    svg.appendChild(mic);
  }

  return svg;
}

export function getStudioSentenceTokens() {
  return [
    { type: 'text', value: "Mon assistant s'appelle " },
    {
      type: 'text-input',
      field: 'assistantName',
      label: "Nom de l'assistant",
      hint: 'Choisissez le prénom ou le nom de votre assistant vocal.',
      maxLength: 64,
      required: true,
      placeholder: 'Ex. Oscar',
      getValue: (state) => state.draftConfig?.assistantName || '',
      getDisplay: (state) => state.draftConfig?.assistantName || '—',
    },
    { type: 'text', value: '.' },
    { type: 'break' },
    { type: 'text', value: 'Il utilise ' },
    {
      type: 'select',
      field: 'provider',
      label: 'Service vocal',
      hint: 'Choisissez le service utilisé par votre assistant.',
      showCheckmark: true,
      getValue: (state) => state.draftConfig.provider,
      getDisplay: (state) => formatProviderName(state.draftConfig.provider),
      getOptions: (_state, caps) => caps.providers,
    },
    { type: 'text', value: ' et me répond en ' },
    {
      type: 'select',
      field: 'language',
      label: 'Langue',
      hint: 'Choisissez la langue dans laquelle vous souhaitez discuter.',
      showCheckmark: true,
      getValue: (state) => state.draftConfig.language,
      getDisplay: (state) => formatLanguageSentence(state.draftConfig.language),
      getOptions: (_state, caps) => caps.languages,
    },
    { type: 'break' },
    { type: 'text', value: 'avec la voix ' },
    {
      type: 'voice',
      field: 'voice',
      label: 'Choisir une voix',
      hint: 'Voix disponibles pour le service sélectionné.',
      getValue: (state) => state.draftConfig.voice,
      getDisplay: (state) => formatVoiceDisplayName(state.draftConfig.voice),
      getOptions: (state, caps) => caps.getVoicesForProvider(state.draftConfig.provider),
    },
    {
      type: 'action',
      action: 'preview-voice',
      icon: 'speaker',
      label: 'Écouter la voix',
      isDisabled: (state) => state.connectionState !== 'connected' || state.voicePreviewPhase === 'preparing',
      isActive: (state) => state.voicePreviewPhase === 'speaking',
      getTitle: (state) =>
        state.voicePreviewPhase === 'speaking'
          ? 'Lecture en cours sur votre CoreS3 (cliquez sur STOP pour arrêter)'
          : 'Écouter cette voix sur votre CoreS3',
    },
    { type: 'text', value: '.' },
    { type: 'break' },
    { type: 'text', value: 'Son volume est réglé à ' },
    {
      type: 'range',
      field: 'volume',
      label: 'Volume du haut-parleur',
      hint: 'Réglez le volume sonore de votre CoreS3.',
      min: 0,
      max: 100,
      step: 1,
      formatValue: (v) => `${v} %`,
      getValue: (state) => (state.draftConfig.muted ? 0 : state.draftConfig.volume),
      getDisplay: (state) => (state.draftConfig.muted ? 'muet' : `${state.draftConfig.volume} %`),
    },
    { type: 'text', value: '.' },
    { type: 'break' },
    { type: 'text', value: 'Il est ' },
    {
      type: 'select',
      field: 'tone',
      label: 'Personnalité',
      hint: 'Choisissez le ton général de votre assistant.',
      showCheckmark: true,
      getValue: (state) => state.draftConfig.tone,
      getDisplay: (state) => formatToneLabel(state.draftConfig.tone),
      getOptions: () => TONE_OPTIONS,
    },
    { type: 'text', value: ' et ' },
    {
      type: 'select',
      field: 'responseLength',
      label: 'Style des réponses',
      hint: 'Choisissez si vous préférez des réponses courtes ou détaillées.',
      showCheckmark: true,
      getValue: (state) => state.draftConfig.responseLength,
      getDisplay: (state) => LENGTH_ADJECTIVES[state.draftConfig.responseLength] || 'concis',
      getOptions: () => LENGTH_OPTIONS,
    },
    { type: 'text', value: '.' },
    { type: 'break' },
    {
      type: 'textarea',
      field: 'systemPrompt',
      label: 'Instructions personnalisées',
      hint: 'Décrivez en quelques phrases comment votre assistant doit se comporter.',
      placeholder: "Ex. Tu t'appelles Oscar. Tu es bienveillant et concis…",
      getValue: (state) => state.draftConfig?.systemPrompt || '',
      getDisplay: () => 'Instructions personnalisées',
      getMaxLength: (_state, caps) => caps.maxSystemPromptLength,
    },
    { type: 'text', value: '.' },
  ];
}

export function createStudioView({ container, fieldEditor, actions }) {
  let phraseEl = null;
  let voiceBtnEl = null;
  let voiceStatusEl = null;
  let autoSaveEl = null;
  let deviceBtnEl = null;
  let deviceWaveEl = null;
  let deviceModeEl = null;
  let deviceMeterEl = null;
  let issueBannerEl = null;

  function ensureLayout() {
    if (!container) return;
    if (container.querySelector('.vk-studio-layout')) return;

    container.replaceChildren();
    const layout = el('div', 'vk-studio-layout');

    issueBannerEl = el('div', 'vk-studio-issue');
    issueBannerEl.hidden = true;

    const columns = el('div', 'vk-studio-columns');

    // Colonne gauche (~60 %) : phrases interactives + confirmation discrète de sauvegarde
    const leftCol = el('section', 'vk-studio-left');
    leftCol.setAttribute('aria-label', 'Personnalisation de votre assistant');

    phraseEl = el('div', 'vk-phrase vk-studio-phrase');
    phraseEl.id = 'studio-phrase';

    autoSaveEl = el('div', 'vk-autosave-status');
    autoSaveEl.id = 'studio-autosave-status';
    autoSaveEl.setAttribute('role', 'status');
    autoSaveEl.setAttribute('aria-live', 'polite');

    leftCol.append(phraseEl, autoSaveEl);

    // Colonne droite (~40 %) : CoreS3 fidèle 4:3 + bouton PARLER dessous
    const rightCol = el('section', 'vk-studio-right');
    rightCol.setAttribute('aria-label', 'Conversation vocale');

    deviceBtnEl = el('button', 'vk-cores3-shell');
    deviceBtnEl.type = 'button';
    deviceBtnEl.id = 'studio-device';
    deviceBtnEl.addEventListener('click', () => actions.triggerVoiceButton());

    const bezelSvg = createCoreS3BezelSvg();
    const screen = el('div', 'vk-cores3-screen');

    deviceModeEl = el('span', 'vk-cores3-meta', 'Gemini · Kore');
    deviceWaveEl = el('span', 'vk-wave vk-cores3-wave');
    deviceWaveEl.setAttribute('aria-hidden', 'true');

    voiceStatusEl = el('strong', 'vk-cores3-state', 'Prêt');
    voiceStatusEl.id = 'studio-voice-status';
    voiceStatusEl.setAttribute('aria-live', 'polite');

    const meterWrap = el('span', 'vk-device-meter vk-cores3-meter');
    meterWrap.setAttribute('aria-hidden', 'true');
    deviceMeterEl = el('span', 'vk-device-meter-bar');
    meterWrap.appendChild(deviceMeterEl);

    screen.append(deviceModeEl, deviceWaveEl, voiceStatusEl, meterWrap);
    deviceBtnEl.append(bezelSvg, screen);

    voiceBtnEl = el('button', 'vk-voice-btn vk-voice-btn-hero', '🎙 PARLER');
    voiceBtnEl.type = 'button';
    voiceBtnEl.id = 'studio-voice-btn';
    voiceBtnEl.addEventListener('click', () => actions.triggerVoiceButton());

    rightCol.append(deviceBtnEl, voiceBtnEl);

    columns.append(leftCol, rightCol);
    layout.append(issueBannerEl, columns);
    container.appendChild(layout);
  }

  function handleTokenCommit(state, token, newValue) {
    const field = token.field;
    if (!field) return;

    if (field === 'provider') {
      const result = applyProviderSwitch(state.draftConfig, newValue, state.voiceCatalog);
      if (!result.ok) {
        actions.showNotice('error', result.notice);
        return;
      }
      actions.replaceDraftConfig(result.nextConfig);
      return;
    }

    if (field === 'volume') {
      const vol = Math.max(0, Math.min(100, Math.round(Number(newValue))));
      actions.updateDraftField('volume', vol, { alsoUnmute: vol > 0, muteIfZero: vol === 0 });
      return;
    }

    actions.updateDraftField(field, newValue);
  }

  function openTokenEditor(state, caps, token, anchorEl) {
    const value = typeof token.getValue === 'function' ? token.getValue(state, caps) : '';
    const options = typeof token.getOptions === 'function' ? token.getOptions(state, caps) : token.options;
    const maxLength = typeof token.getMaxLength === 'function' ? token.getMaxLength(state, caps) : token.maxLength;

    fieldEditor.open(
      {
        type: token.type,
        label: token.label,
        hint: token.hint,
        showCheckmark: Boolean(token.showCheckmark),
        value,
        options,
        min: token.min,
        max: token.max,
        step: token.step,
        maxLength,
        placeholder: token.placeholder,
        required: token.required,
        formatValue: token.formatValue,
        onCommit: (nextVal) => handleTokenCommit(state, token, nextVal),
      },
      anchorEl
    );
  }

  function renderIssueBanner(route) {
    if (!issueBannerEl) return;
    if (route?.detectionCase !== DETECTION_CASES.CASE_E_CONNECTION_ISSUE || !route?.issue) {
      issueBannerEl.hidden = true;
      issueBannerEl.replaceChildren();
      return;
    }

    const isWifi = route.issue.code === 'WIFI_TEMPORARILY_DISCONNECTED';
    const text = isWifi
      ? 'Votre CoreS3 n’est pas connecté au Wi-Fi pour le moment.'
      : (route.issue.friendlyMessage || route.issue.message || 'Le service vocal est momentanément indisponible.');

    if (!String(text).trim()) {
      issueBannerEl.hidden = true;
      issueBannerEl.replaceChildren();
      return;
    }

    issueBannerEl.hidden = false;
    issueBannerEl.replaceChildren();

    issueBannerEl.appendChild(el('span', 'vk-studio-issue-text', text));

    const actBtn = el(
      'button',
      'vk-btn-ghost vk-btn-sm',
      isWifi ? 'Modifier le Wi-Fi' : 'Réessayer'
    );
    actBtn.type = 'button';
    actBtn.addEventListener('click', () => {
      if (isWifi) {
        actions.openWifiEditor();
      } else {
        actions.refreshFromDevice();
      }
    });
    issueBannerEl.appendChild(actBtn);
  }

  function renderLiveState(state, route = null) {
    if (route) {
      renderIssueBanner(route);
    }
    const connected = state.connectionState === 'connected' && !state.flashingActive;
    const ds = state.deviceStatus;
    const btnSpec = getContextualButtonSpec({
      connected,
      deviceStatus: ds,
      voicePreviewPhase: state.voicePreviewPhase || 'idle',
    });

    if (voiceBtnEl) {
      const label = btnSpec.label === 'PARLER' ? '🎙 PARLER' : btnSpec.label;
      voiceBtnEl.textContent = label;
      voiceBtnEl.disabled = !btnSpec.enabled;
      voiceBtnEl.dataset.tone = btnSpec.tone;
      voiceBtnEl.dataset.ctxAction = btnSpec.action || '';
    }

    const friendlyVoiceLabel = getFriendlyVoiceStateLabel(ds, state.voicePreviewPhase);
    if (voiceStatusEl) {
      voiceStatusEl.textContent = friendlyVoiceLabel;
    }

    // Statut de sauvegarde automatique discret
    if (autoSaveEl) {
      autoSaveEl.replaceChildren();
      const autoStatus = getFriendlyAutoSaveStatus({
        phase: state.syncState?.autoSavePhase || 'idle',
        promptRequiresReboot: Boolean(state.promptRequiresReboot),
      });
      autoSaveEl.dataset.tone = autoStatus.tone;
      if (autoStatus.text) {
        autoSaveEl.appendChild(el('span', null, autoStatus.text));
      }
      if (autoStatus.canRetry) {
        const retryBtn = el('button', 'vk-link-subtle vk-autosave-retry', 'Réessayer');
        retryBtn.type = 'button';
        retryBtn.addEventListener('click', () => actions.retrySync());
        autoSaveEl.appendChild(retryBtn);
      } else if (state.promptRequiresReboot && state.syncState?.autoSavePhase === 'saved') {
        const rebootBtn = el('button', 'vk-link-subtle vk-autosave-retry', 'Redémarrer');
        rebootBtn.type = 'button';
        rebootBtn.addEventListener('click', () => actions.restartDevice());
        autoSaveEl.appendChild(rebootBtn);
      }
    }

    // Représentation graphique du CoreS3
    const isLiveWave =
      state.voicePreviewPhase === 'speaking' ||
      ds?.state === 'LISTENING' ||
      ds?.state === 'SPEAKING' ||
      Boolean(ds?.audioPlaying);
    const isThinking = ds?.state === 'PROCESSING';
    const isError = ds?.state === 'ERROR';

    if (deviceBtnEl) {
      deviceBtnEl.classList.toggle('is-live', isLiveWave);
      deviceBtnEl.classList.toggle('is-thinking', isThinking);
      deviceBtnEl.classList.toggle('is-error', isError);
      deviceBtnEl.classList.toggle('is-offline', !connected);
      deviceBtnEl.disabled = !btnSpec.enabled;
      deviceBtnEl.setAttribute('aria-label', `CoreS3 · ${btnSpec.label}`);
    }
    if (deviceWaveEl) {
      ensureWaveBars(deviceWaveEl, DEVICE_WAVE_HEIGHTS);
    }
    if (deviceModeEl) {
      const prov = formatProviderName(normalizeProvider(ds?.provider) || state.draftConfig.provider);
      const voice = formatVoiceDisplayName(ds?.voice || state.draftConfig.voice);
      deviceModeEl.textContent = `${prov} · ${voice}`;
    }
    if (deviceMeterEl) {
      const rmsPct = connected && ds ? Math.min(100, Math.round(((ds.micLevelRms || 0) / 8000) * 100)) : 0;
      deviceMeterEl.style.width = `${rmsPct}%`;
    }
  }

  function render(state, route) {
    ensureLayout();
    const caps = resolveCapabilities(state);
    renderIssueBanner(route);

    if (phraseEl) {
      renderSentence(phraseEl, getStudioSentenceTokens(), {
        state,
        caps,
        onEdit: (token, anchorEl) => openTokenEditor(state, caps, token, anchorEl),
        onAction: (actionName) => {
          if (actionName === 'preview-voice') {
            if (state.voicePreviewPhase === 'speaking') {
              actions.stopImmediate();
            } else {
              actions.testVoice();
            }
          }
        },
      });
    }

    renderLiveState(state);
  }

  return {
    render,
    renderLiveState,
  };
}
