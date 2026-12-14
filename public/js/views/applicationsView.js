/**
 * Vue Applications — VoiceKit Studio v0.7.0 « Application Engine ».
 *
 * - Bibliothèque de cartes (uniquement les 2 applications réellement utilisables) :
 *     1. Assistant personnel
 *     2. Quiz interactif
 * - Configurateur interactif du Quiz par phrases naturelles (sentenceRenderer.js)
 * - Essai temporaire (preview) et activation persistante (activate) sur le CoreS3 réel
 * - Compatibilité explicite avec le firmware v0.4.1 (sans envoi de commande incompatible)
 */

import { INTERACTIVE_QUIZ_APP_ID, PERSONAL_ASSISTANT_APP_ID } from '../apps/applicationRegistry.js';
import { buildQuizSentenceTokens } from '../apps/quizConfig.js';
import { renderSentence } from '../simple/sentenceRenderer.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function createAssistantSvgIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('vk-app-icon-svg');

  const mic = document.createElementNS(SVG_NS, 'rect');
  mic.setAttribute('x', '15');
  mic.setAttribute('y', '7');
  mic.setAttribute('width', '10');
  mic.setAttribute('height', '16');
  mic.setAttribute('rx', '5');
  svg.appendChild(mic);

  const arc = document.createElementNS(SVG_NS, 'path');
  arc.setAttribute('d', 'M10 19a10 10 0 0 0 20 0M20 29v5M15 34h10');
  svg.appendChild(arc);

  const waveL = document.createElementNS(SVG_NS, 'path');
  waveL.setAttribute('d', 'M6 14v6M34 14v6');
  svg.appendChild(waveL);

  return svg;
}

function createQuizSvgIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('vk-app-icon-svg');

  const card = document.createElementNS(SVG_NS, 'rect');
  card.setAttribute('x', '6');
  card.setAttribute('y', '6');
  card.setAttribute('width', '28');
  card.setAttribute('height', '28');
  card.setAttribute('rx', '7');
  svg.appendChild(card);

  const qMark = document.createElementNS(SVG_NS, 'path');
  qMark.setAttribute('d', 'M16.5 15.5a3.5 3.5 0 1 1 5.4 2.9c-.9.6-1.9 1.3-1.9 2.6v.5');
  svg.appendChild(qMark);

  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '20');
  dot.setAttribute('cy', '26');
  dot.setAttribute('r', '1.2');
  dot.setAttribute('fill', 'currentColor');
  svg.appendChild(dot);

  return svg;
}

export function createApplicationsView({
  container,
  registry,
  onConfigureAssistant,
  onActivateAssistant,
  onOpenQuizConfig,
  onBackToLibrary,
  onEditQuizField,
  onPreviewQuiz,
  onActivateQuiz,
  onStopApplication,
  onOpenFirmwareUpdate,
}) {
  function renderLibrary(state, isEnglish) {
    const root = el('div', 'vk-apps-layout');

    const header = el('div', 'vk-apps-header');
    header.appendChild(el('h1', 'vk-apps-title', isEnglish ? 'Applications' : 'Applications'));
    header.appendChild(
      el(
        'p',
        'vk-apps-subtitle',
        isEnglish
          ? 'Choose, configure, and run standalone applications on your M5Stack CoreS3 without coding.'
          : 'Choisissez, configurez et installez des applications autonomes sur votre M5Stack CoreS3 sans programmer.'
      )
    );
    root.appendChild(header);

    const supportsApps = Boolean(state.capabilities?.supportsApplications);
    const activeId = state.activeApplication?.id || PERSONAL_ASSISTANT_APP_ID;
    const isPreview = Boolean(state.activeApplication?.preview);
    const busy = Boolean(state.appTransferInFlight);

    if (state.connectionState === 'connected' && !supportsApps) {
      const notice = el('div', 'vk-apps-compat-banner');
      const noticeText = el(
        'p',
        'vk-apps-compat-text',
        isEnglish
          ? `Your CoreS3 is running firmware v${state.deviceInfo?.version || '0.4.1'}. Your Personal Assistant continues to work normally. Update to firmware v0.5.0 to install and run applications such as Interactive Quiz.`
          : `Votre CoreS3 utilise le firmware v${state.deviceInfo?.version || '0.4.1'}. Votre assistant personnel continue de fonctionner normalement. Mettez à jour vers le firmware v0.5.0 pour installer et exécuter des applications comme le Quiz interactif.`
      );
      notice.appendChild(noticeText);
      const updateBtn = el(
        'button',
        'vk-btn vk-btn-primary vk-btn-sm',
        isEnglish ? 'Update firmware' : 'Mettre à jour le firmware'
      );
      updateBtn.type = 'button';
      updateBtn.id = 'btn-apps-update-firmware';
      updateBtn.addEventListener('click', () => onOpenFirmwareUpdate?.());
      notice.appendChild(updateBtn);
      root.appendChild(notice);
    }

    const grid = el('div', 'vk-apps-grid');
    const apps = registry.list();

    for (const app of apps) {
      const isActive = activeId === app.id;
      const card = el('article', `vk-app-card${isActive ? ' is-active' : ''}`);
      card.dataset.appId = app.id;

      const cardTop = el('div', 'vk-app-card-top');
      const iconWrap = el('div', 'vk-app-icon-wrap');
      iconWrap.appendChild(app.icon === 'quiz' ? createQuizSvgIcon() : createAssistantSvgIcon());
      cardTop.appendChild(iconWrap);

      if (isActive) {
        const badgeText = isPreview
          ? isEnglish
            ? 'Preview active'
            : 'Essai en cours'
          : isEnglish
          ? 'Active on CoreS3'
          : 'Active sur le CoreS3';
        const badge = el('span', `vk-app-badge${isPreview ? ' is-preview' : ''}`, badgeText);
        cardTop.appendChild(badge);
      }
      card.appendChild(cardTop);

      card.appendChild(el('h2', 'vk-app-card-title', isEnglish ? app.name.en : app.name.fr));
      card.appendChild(el('p', 'vk-app-card-desc', isEnglish ? app.description.en : app.description.fr));

      const actions = el('div', 'vk-app-card-actions');

      if (app.id === PERSONAL_ASSISTANT_APP_ID) {
        const cfgBtn = el(
          'button',
          'vk-btn vk-btn-ghost',
          isEnglish ? 'Configure' : 'Configurer'
        );
        cfgBtn.type = 'button';
        cfgBtn.dataset.appAction = 'configure-assistant';
        cfgBtn.addEventListener('click', () => onConfigureAssistant?.());
        actions.appendChild(cfgBtn);

        if (!isActive && supportsApps) {
          const actBtn = el(
            'button',
            'vk-btn vk-btn-primary',
            isEnglish ? 'Activate on my CoreS3' : 'Activer sur mon CoreS3'
          );
          actBtn.type = 'button';
          actBtn.dataset.appAction = 'activate-assistant';
          actBtn.disabled = busy;
          actBtn.addEventListener('click', () => onActivateAssistant?.());
          actions.appendChild(actBtn);
        }
      } else if (app.id === INTERACTIVE_QUIZ_APP_ID) {
        const cfgBtn = el(
          'button',
          supportsApps ? 'vk-btn vk-btn-primary' : 'vk-btn vk-btn-ghost',
          isEnglish ? 'Configure' : 'Configurer'
        );
        cfgBtn.type = 'button';
        cfgBtn.dataset.appAction = 'configure-quiz';
        cfgBtn.disabled = busy;
        cfgBtn.addEventListener('click', () => onOpenQuizConfig?.());
        actions.appendChild(cfgBtn);

        if (isActive && isPreview && supportsApps) {
          const stopBtn = el(
            'button',
            'vk-btn vk-btn-ghost',
            isEnglish ? 'Stop preview' : 'Arrêter l’essai'
          );
          stopBtn.type = 'button';
          stopBtn.dataset.appAction = 'stop-app';
          stopBtn.disabled = busy;
          stopBtn.addEventListener('click', () => onStopApplication?.());
          actions.appendChild(stopBtn);
        }
      }

      card.appendChild(actions);
      grid.appendChild(card);
    }

    root.appendChild(grid);
    return root;
  }

  function renderQuizConfigurator(state, isEnglish) {
    const root = el('div', 'vk-apps-layout vk-quiz-config-layout');
    root.setAttribute('translate', 'no');

    const topBar = el('div', 'vk-quiz-topbar');
    const backBtn = el(
      'button',
      'vk-btn vk-btn-ghost vk-btn-sm',
      isEnglish ? '← Back to applications' : '← Retour aux applications'
    );
    backBtn.type = 'button';
    backBtn.id = 'btn-quiz-back';
    backBtn.addEventListener('click', () => onBackToLibrary?.());
    topBar.appendChild(backBtn);

    const activeId = state.activeApplication?.id || PERSONAL_ASSISTANT_APP_ID;
    const isQuizActive = activeId === INTERACTIVE_QUIZ_APP_ID;
    const isPreview = Boolean(state.activeApplication?.preview);
    const supportsApps = Boolean(state.capabilities?.supportsApplications);
    const busy = Boolean(state.appTransferInFlight);

    if (isQuizActive) {
      const badge = el(
        'span',
        `vk-app-badge${isPreview ? ' is-preview' : ''}`,
        isPreview
          ? isEnglish
            ? 'Preview running on CoreS3'
            : 'Essai en cours sur le CoreS3'
          : isEnglish
          ? 'Active on CoreS3'
          : 'Actif sur le CoreS3'
      );
      topBar.appendChild(badge);
    }
    root.appendChild(topBar);

    const header = el('div', 'vk-apps-header');
    header.appendChild(
      el('h1', 'vk-apps-title', isEnglish ? 'Interactive Quiz' : 'Quiz interactif')
    );
    header.appendChild(
      el(
        'p',
        'vk-apps-subtitle',
        isEnglish
          ? 'Customize your quiz below, try it live on your CoreS3, or save it for standalone use.'
          : 'Personnalisez votre quiz ci-dessous, essayez-le sur votre CoreS3 ou enregistrez-le pour un usage autonome.'
      )
    );
    root.appendChild(header);

    if (state.connectionState === 'connected' && !supportsApps) {
      const notice = el('div', 'vk-apps-compat-banner');
      notice.appendChild(
        el(
          'p',
          'vk-apps-compat-text',
          isEnglish
            ? 'Firmware v0.5.0 is required on your CoreS3 to try or activate the Interactive Quiz.'
            : 'Le firmware v0.5.0 est requis sur votre CoreS3 pour essayer ou activer le Quiz interactif.'
        )
      );
      const updateBtn = el(
        'button',
        'vk-btn vk-btn-primary vk-btn-sm',
        isEnglish ? 'Update firmware' : 'Mettre à jour le firmware'
      );
      updateBtn.type = 'button';
      updateBtn.addEventListener('click', () => onOpenFirmwareUpdate?.());
      notice.appendChild(updateBtn);
      root.appendChild(notice);
    }

    const panel = el('div', 'vk-quiz-sentence-panel');
    const sentenceBox = el('div', 'vk-sentence vk-quiz-sentence');
    sentenceBox.id = 'quiz-interactive-sentences';
    if (state.quizCatalog) {
      const tokens = buildQuizSentenceTokens(state.quizCatalog, isEnglish);
      renderSentence(sentenceBox, tokens, {
        state,
        caps: state.capabilities,
        onEdit: (item, anchor) => onEditQuizField?.(item, anchor),
        onAction: () => {},
      });
    } else {
      sentenceBox.textContent = isEnglish
        ? 'Loading quiz questions...'
        : 'Chargement des questions du quiz...';
    }
    panel.appendChild(sentenceBox);

    if (state.appTransferProgress) {
      const prog = el(
        'p',
        'vk-quiz-transfer-status',
        isEnglish
          ? `Transferring to CoreS3... (${state.appTransferProgress.percent}%)`
          : `Transfert vers le CoreS3… (${state.appTransferProgress.percent} %)`
      );
      panel.appendChild(prog);
    }

    const actions = el('div', 'vk-quiz-actions');

    const tryBtn = el(
      'button',
      'vk-btn vk-btn-ghost',
      isEnglish ? 'Try the quiz' : 'Essayer le quiz'
    );
    tryBtn.type = 'button';
    tryBtn.id = 'btn-quiz-try';
    tryBtn.disabled = busy || !supportsApps || !state.quizCatalog;
    tryBtn.addEventListener('click', () => onPreviewQuiz?.());
    actions.appendChild(tryBtn);

    const activateBtn = el(
      'button',
      'vk-btn vk-btn-primary',
      isEnglish ? 'Activate on my CoreS3' : 'Activer sur mon CoreS3'
    );
    activateBtn.type = 'button';
    activateBtn.id = 'btn-quiz-activate';
    activateBtn.disabled = busy || !supportsApps || !state.quizCatalog;
    activateBtn.addEventListener('click', () => onActivateQuiz?.());
    actions.appendChild(activateBtn);

    if (isQuizActive && supportsApps) {
      const backAssistantBtn = el(
        'button',
        'vk-btn vk-btn-ghost',
        isPreview
          ? isEnglish
            ? 'Stop preview'
            : 'Arrêter l’essai'
          : isEnglish
          ? 'Return to my assistant'
          : 'Revenir à mon assistant'
      );
      backAssistantBtn.type = 'button';
      backAssistantBtn.id = 'btn-quiz-return-assistant';
      backAssistantBtn.disabled = busy;
      backAssistantBtn.addEventListener('click', () => {
        if (isPreview) onStopApplication?.();
        else onActivateAssistant?.();
      });
      actions.appendChild(backAssistantBtn);
    }

    panel.appendChild(actions);

    if (state.quizLiveStatus) {
      const live = el('div', 'vk-quiz-live-card');
      const liveTitle = el(
        'strong',
        'vk-quiz-live-title',
        isEnglish ? 'CoreS3 live quiz status' : 'Progression en direct sur le CoreS3'
      );
      live.appendChild(liveTitle);
      const qNum = (state.quizLiveStatus.questionIndex ?? 0) + 1;
      const total = state.quizLiveStatus.totalQuestions ?? state.quizSettings.questionCount;
      const score = state.quizLiveStatus.score ?? 0;
      const info = state.quizLiveStatus.completed
        ? isEnglish
          ? `Quiz finished — Final score: ${score} / ${total} (${state.quizLiveStatus.percent ?? 0}%)`
          : `Quiz terminé — Score final : ${score} / ${total} (${state.quizLiveStatus.percent ?? 0} %)`
        : isEnglish
        ? `Question ${qNum} / ${total} · Current score: ${score}`
        : `Question ${qNum} / ${total} · Score actuel : ${score}`;
      live.appendChild(el('p', 'vk-quiz-live-text', info));
      panel.appendChild(live);
    }

    root.appendChild(panel);
    return root;
  }

  return {
    render(state) {
      if (!container) return;
      const isEnglish = document.documentElement.lang === 'en';
      const content =
        state.configuringAppId === INTERACTIVE_QUIZ_APP_ID
          ? renderQuizConfigurator(state, isEnglish)
          : renderLibrary(state, isEnglish);
      container.replaceChildren(content);
    },
  };
}
