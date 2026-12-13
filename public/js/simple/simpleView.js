/**
 * Vue principale unifiée de VoiceKit Studio v0.3.0.
 * Interface unique à phrases interactives, bloc compact d'instructions,
 * gestion complète des profils personnalisés et sections techniques dépliables.
 * Construction 100 % par API DOM (aucune injection HTML).
 */

import {
  RECOMMENDED_MIC_CONFIG,
  buildEffectivePromptPreview,
  computeConfigActionStates,
  configsEqual,
} from '../configuration.js';
import {
  applyProviderSwitch,
  formatProviderName,
  formatVoiceDisplayName,
  resolveCapabilities,
} from './capabilityResolver.js';
import { createFieldEditor } from './fieldEditor.js';
import { ensureWaveBars, renderSimpleLivePanel } from './livePanel.js';
import {
  getActiveProfileStatus,
  shouldConfirmProfileSwitch,
} from './profileHelper.js';
import {
  SIMPLE_TABS,
  STYLE_OPTIONS,
  getSentenceTokensForTab,
  getTabHelpContent,
} from './sentenceDefinitions.js';
import { renderSentence } from './sentenceRenderer.js';

const LOGO_WAVE_HEIGHTS = [10, 20, 30, 16, 24, 10];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(Number(bytes))) return '—';
  const n = Number(bytes);
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} Mo`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${n} o`;
}

function formatUptime(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return '—';
  const totalSec = Math.floor(Number(ms) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function createSimpleView({ actions }) {
  const fieldEditor = createFieldEditor(document.getElementById('simple-field-dialog'));
  let lastRenderState = null;
  let lastRenderCaps = null;
  let instructionsExpanded = false;

  const helpBtn = document.getElementById('simple-help-btn');
  if (helpBtn) {
    helpBtn.addEventListener('click', () => {
      if (!lastRenderState) return;
      const help = getTabHelpContent(lastRenderState.simpleTab, lastRenderCaps || {});
      fieldEditor.openHelp(help, helpBtn);
    });
  }

  function getLiveElements() {
    return {
      stateBadge: document.getElementById('simple-live-state'),
      syncBadge: document.getElementById('simple-sync-badge'),
      summaryEl: document.getElementById('simple-summary'),
      mainVoiceBtn: document.getElementById('simple-voice-btn'),
      btnSave: document.getElementById('simple-btn-save'),
      btnRestore: document.getElementById('simple-btn-restore'),
      btnRetry: document.getElementById('simple-btn-retry'),
      infoEl: document.getElementById('simple-info'),
      deviceBtn: document.getElementById('simple-device'),
      deviceWave: document.getElementById('simple-device-wave'),
      deviceMode: document.getElementById('simple-device-mode'),
      deviceScreen: document.getElementById('simple-device-screen'),
      deviceMeterBar: document.getElementById('simple-device-meter'),
    };
  }

  function openListeningDetails() {
    const details = document.getElementById('simple-listening-details');
    if (details) {
      details.open = true;
      details.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function openCreateProfileDialog(state, anchorEl) {
    fieldEditor.openProfileForm(
      {
        title: 'Créer un profil sur ce PC',
        hint: 'Ce profil sera enregistré localement sur ce PC (sans aucun secret). Pour le conserver sur le CoreS3 après redémarrage, clique ensuite sur Enregistrer.',
        initialName: '',
        initialDescription: state.draftConfig.role || '',
        submitLabel: 'Créer le profil',
        onSubmit: ({ name, description }) => actions.createCustomProfile(name, description),
      },
      anchorEl
    );
  }

  function openInstructionsEditor(state, caps, anchorEl) {
    fieldEditor.open(
      {
        type: 'textarea',
        label: 'Instructions personnalisées',
        hint: 'Décris comment tu veux que ton assistant se comporte. La modification est transmise après validation.',
        value: state.draftConfig.systemPrompt || '',
        maxLength: caps.maxSystemPromptLength,
        placeholder: "Ex. Tu t'appelles Oscar. Tu es un assistant bienveillant…",
        onCommit: (nextText) => {
          actions.updateDraftField('systemPrompt', nextText);
        },
      },
      anchorEl
    );
  }

  function handleFieldCommit(state, token, newValue, anchorEl) {
    const field = token.field;
    if (!field) return;

    if (field === 'profileSelection') {
      const idx = Number(newValue);
      const profiles = state.profilesManager ? state.profilesManager.getAllProfiles() : [];
      const target = profiles[idx];
      if (!target) return;

      if (shouldConfirmProfileSwitch(state, target.config)) {
        requestAnimationFrame(() => {
          fieldEditor.openConfirm(
            {
              title: 'Changer de profil',
              message: `Charger le profil ${target.config.profileName} remplacera certains de tes réglages actuels.`,
              confirmLabel: 'Charger le profil',
              cancelLabel: 'Annuler',
              onConfirm: () => actions.loadProfileByIndex(idx),
            },
            anchorEl
          );
        });
        return;
      }

      actions.loadProfileByIndex(idx);
      return;
    }

    if (field === 'silenceFiltering') {
      if (newValue === 'normal') {
        actions.resetSilenceFiltering();
      } else {
        actions.setSimpleNotice(
          'Ajuste tes réglages personnalisés dans « Réglages détaillés » ci-dessous.',
          'info'
        );
        requestAnimationFrame(() => openListeningDetails());
      }
      return;
    }

    if (field === 'provider') {
      const result = applyProviderSwitch(state.draftConfig, newValue, state.voiceCatalog);
      if (!result.ok) {
        actions.setSimpleNotice(result.notice, 'error');
        return;
      }
      actions.replaceDraftConfig(result.nextConfig, result.notice, 'info');
      return;
    }

    if (field === 'testPhrase') {
      actions.setTestPhrase(String(newValue || '').trim());
      return;
    }

    if (field === 'volume') {
      const vol = Math.max(0, Math.min(100, Math.round(Number(newValue))));
      actions.updateDraftField('volume', vol, {
        alsoUnmute: true,
        notice: `Volume réglé à ${vol} %.`,
      });
      return;
    }

    if (field === 'muted') {
      const muted = Boolean(newValue);
      actions.updateDraftField('muted', muted, {
        notice: muted ? 'Son du haut-parleur coupé.' : 'Son du haut-parleur activé.',
      });
      return;
    }

    if (field.startsWith('mic.')) {
      const micKey = field.slice(4);
      const val = Math.round(Number(newValue));
      actions.updateMicField(micKey, val);
      return;
    }

    actions.updateDraftField(field, newValue);
  }

  function openTokenEditor(state, caps, token, anchorEl) {
    const value = typeof token.getValue === 'function' ? token.getValue(state, caps) : '';
    const options = typeof token.getOptions === 'function' ? token.getOptions(state, caps) : token.options;
    const maxLength = typeof token.getMaxLength === 'function' ? token.getMaxLength(state, caps) : token.maxLength;

    const spec = {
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
      allowEmpty: token.allowEmpty,
      formatValue: token.formatValue,
      footerAction: token.hasCreateProfileAction
        ? {
            label: '+ Créer un profil',
            onClick: () => openCreateProfileDialog(state, anchorEl),
          }
        : null,
      onCommit: (nextVal) => handleFieldCommit(state, token, nextVal, anchorEl),
    };

    fieldEditor.open(spec, anchorEl);
  }

  function renderHeader(state) {
    const logoWave = document.getElementById('simple-logo-wave');
    ensureWaveBars(logoWave, LOGO_WAVE_HEIGHTS);

    const connected = state.connectionState === 'connected';
    const connecting = state.connectionState === 'connecting';
    const ds = state.deviceStatus;

    // Bouton Firmware : toujours accessible (même déconnecté ou firmware incompatible)
    const fwBtn = document.getElementById('btn-firmware');
    if (fwBtn) {
      fwBtn.disabled = false;
    }

    // État USB réel (compact)
    const usbEl = document.getElementById('simple-usb-status');
    if (usbEl) {
      usbEl.textContent = state.flashingActive ? 'Flashage…' : connecting ? 'Connexion…' : 'CoreS3';
      usbEl.dataset.tone = state.flashingActive ? 'warn' : connected ? 'good' : connecting ? 'warn' : 'off';
      usbEl.title = state.flashingActive
        ? 'Installation du firmware en cours'
        : connected
        ? 'CoreS3 connecté par USB'
        : connecting
        ? 'Connexion USB en cours…'
        : 'CoreS3 déconnecté';
    }

    // État Wi-Fi réel (RSSI dBm dans l'infobulle)
    const wifiEl = document.getElementById('simple-wifi-status');
    if (wifiEl) {
      wifiEl.textContent = 'Wi-Fi';
      if (!connected || !ds || state.flashingActive) {
        wifiEl.dataset.tone = 'off';
        wifiEl.title = 'Connecte le CoreS3 pour lire l’état Wi-Fi';
      } else if (ds.wifiConnected) {
        wifiEl.dataset.tone = 'good';
        wifiEl.title = `Wi-Fi connecté (${ds.rssiDbm} dBm)`;
      } else {
        wifiEl.dataset.tone = 'warn';
        wifiEl.title = ds.wifiConfigured ? 'Wi-Fi indisponible' : 'Wi-Fi non configuré';
      }
    }

    // Bouton Connecter / Déconnecter
    const connectBtn = document.getElementById('simple-btn-connect');
    if (connectBtn) {
      connectBtn.textContent = connected ? 'Déconnecter' : connecting ? 'Connexion…' : 'Connecter';
      connectBtn.title = connected ? 'Déconnecter le CoreS3' : 'Connecter le CoreS3 en USB';
      connectBtn.disabled = connecting || Boolean(state.flashingActive);
      connectBtn.classList.toggle('vk-btn-primary', !connected);
      connectBtn.classList.toggle('vk-btn-ghost', connected);
    }
  }

  function renderTabs(state) {
    const nav = document.getElementById('simple-tabs');
    if (!nav) return;
    const frag = document.createDocumentFragment();
    for (const tab of SIMPLE_TABS) {
      const btn = el('button', 'vk-tab-btn', tab.label);
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(state.simpleTab === tab.id));
      btn.dataset.simpleTab = tab.id;
      btn.addEventListener('click', () => actions.setSimpleTab(tab.id));
      frag.appendChild(btn);
    }
    nav.replaceChildren(frag);
  }

  function buildMicDetailsGrid(cfg) {
    const vadGrid = el('div', 'vk-adv-grid');
    const vadFields = [
      ['minCaptureDurationMs', 'Durée min. capture (ms)', 150, 2000, 25],
      ['minConsecutiveSpeechMs', 'Segment continu min. (ms)', 60, 1000, 10],
      ['silenceValidationMs', 'Durée validation silence (ms)', 400, 4000, 100],
      ['speechThresholdFloorRms', 'Seuil silence (RMS)', 100, 2500, 20],
      ['minSpeechDurationMs', 'Durée min. parole (ms)', 100, 2000, 25],
      ['maxRecordDurationMs', 'Durée max. capture (ms)', 3000, 30000, 500],
    ];
    vadFields.forEach(([key, label, min, max, step]) => {
      const wrap = el('label', 'vk-adv-field');
      wrap.append(el('span', '', label));
      const input = el('input', 'vk-adv-input');
      input.type = 'number';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(cfg.mic[key]);
      input.addEventListener('change', () => {
        const v = Math.round(Number(input.value));
        if (Number.isFinite(v)) actions.updateMicField(key, v);
      });
      wrap.append(input);
      vadGrid.append(wrap);
    });
    return vadGrid;
  }

  function buildInstructionsCard(state, caps) {
    const card = el('div', 'vk-instructions-card');
    const head = el('div', 'vk-instructions-head');
    head.append(el('span', 'vk-instructions-title', 'Instructions personnalisées'));

    const editBtn = el('button', 'vk-btn-ghost vk-btn-sm', '✎ Modifier');
    editBtn.type = 'button';
    editBtn.id = 'btn-edit-instructions';
    editBtn.addEventListener('click', () => openInstructionsEditor(state, caps, editBtn));
    head.append(editBtn);

    const rawText = String(state.draftConfig.systemPrompt || '').trim();
    const textEl = el(
      'p',
      `vk-instructions-text${rawText ? '' : ' is-empty'}${rawText && !instructionsExpanded ? ' is-clamped' : ''}`,
      rawText || 'Aucune instruction personnalisée définie.'
    );
    textEl.id = 'personality-instructions-preview';

    card.append(head, textEl);

    const lineCount = rawText ? rawText.split(/\r?\n/).length : 0;
    const isLong = rawText.length > 160 || lineCount > 3;
    if (isLong) {
      const foot = el('div', 'vk-instructions-foot');
      const toggleBtn = el('button', 'vk-link-btn', instructionsExpanded ? 'Réduire' : 'Voir la suite');
      toggleBtn.type = 'button';
      toggleBtn.addEventListener('click', () => {
        instructionsExpanded = !instructionsExpanded;
        render(state);
      });
      foot.append(toggleBtn);
      card.append(foot);
    }

    return card;
  }

  function buildProfilesManagerDetails(state) {
    const details = el('details', 'vk-details');
    details.id = 'simple-profiles-manager';
    details.append(el('summary', '', 'Gérer mes profils sur ce PC'));

    details.append(
      el(
        'p',
        'vk-subtle-note',
        'Créer un profil sur ce PC sauvegarde une configuration réutilisable localement (sans secrets). Pour conserver tes réglages sur le CoreS3 après redémarrage, utilise le bouton Enregistrer.'
      )
    );

    const topRow = el('div', 'vk-extra-row');
    topRow.style.marginTop = '8px';

    const createBtn = el('button', 'vk-btn-primary vk-btn-sm', '+ Créer un profil');
    createBtn.type = 'button';
    createBtn.addEventListener('click', () => openCreateProfileDialog(state, createBtn));

    const importBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Importer JSON');
    importBtn.type = 'button';
    importBtn.addEventListener('click', () => actions.importProfile());

    const exportCurBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Exporter la config active');
    exportCurBtn.type = 'button';
    exportCurBtn.addEventListener('click', () => actions.exportCurrentProfile());

    topRow.append(createBtn, importBtn, exportCurBtn);
    details.append(topRow);

    const list = el('div', 'vk-profile-list');
    const all = state.profilesManager ? state.profilesManager.getAllProfiles() : [];
    const activeName = state.draftConfig.profileName;

    all.forEach((item, idx) => {
      const p = item.config;
      const row = el('div', 'vk-profile-row');

      const info = el('div', 'vk-profile-row-info');
      const titleText = `${p.profileName}${p.profileName === activeName ? ' · actif' : ''}${item.builtIn ? ' (origine)' : ' (personnel)'}`;
      info.append(el('span', 'vk-profile-row-name', titleText));
      info.append(
        el(
          'span',
          'vk-profile-row-meta',
          `${formatProviderName(p.provider)} · ${formatVoiceDisplayName(p.voice)} · ${p.language} · ${p.volume} %`
        )
      );

      const rowActions = el('div', 'vk-profile-row-actions');

      const dupBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Dupliquer');
      dupBtn.type = 'button';
      dupBtn.addEventListener('click', () => actions.duplicateProfile(idx));
      rowActions.append(dupBtn);

      const expBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Exporter');
      expBtn.type = 'button';
      expBtn.addEventListener('click', () => actions.exportProfileByIndex(idx));
      rowActions.append(expBtn);

      if (!item.builtIn) {
        const customIdx = Number(item.id.replace('custom-', ''));

        const updateBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Mettre à jour');
        updateBtn.type = 'button';
        updateBtn.title = 'Remplace ce profil local par les réglages actuels.';
        updateBtn.addEventListener('click', () => actions.updateCustomProfileFromDraft(customIdx));
        rowActions.append(updateBtn);

        const renameBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Renommer');
        renameBtn.type = 'button';
        renameBtn.addEventListener('click', () => {
          fieldEditor.openProfileForm(
            {
              title: 'Renommer le profil',
              initialName: p.profileName,
              initialDescription: p.role || '',
              submitLabel: 'Enregistrer le nom',
              onSubmit: ({ name, description }) => actions.renameCustomProfile(customIdx, name, description),
            },
            renameBtn
          );
        });
        rowActions.append(renameBtn);

        const delBtn = el('button', 'vk-btn-danger vk-btn-sm', 'Supprimer');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          fieldEditor.openConfirm(
            {
              title: 'Supprimer le profil',
              message: `Supprimer définitivement le profil personnalisé « ${p.profileName} » de ce PC ?`,
              confirmLabel: 'Supprimer',
              cancelLabel: 'Annuler',
              onConfirm: () => actions.deleteCustomProfile(customIdx),
            },
            delBtn
          );
        });
        rowActions.append(delBtn);
      }

      row.append(info, rowActions);
      list.append(row);
    });

    details.append(list);
    return details;
  }

  function renderTabExtras(state, caps) {
    const extras = document.getElementById('simple-tab-extras');
    if (!extras) return;
    extras.replaceChildren();

    const tab = state.simpleTab;
    const connected = state.connectionState === 'connected';
    const ds = state.deviceStatus;
    const cfg = state.draftConfig;

    if (tab === 'conversation') {
      if (state.voicePreviewPhase === 'preparing' || state.voicePreviewPhase === 'speaking') {
        const bar = el('div', 'vk-inline-banner');
        const label =
          state.voicePreviewPhase === 'preparing'
            ? ds?.state === 'AI_CONNECTING'
              ? 'Connexion au fournisseur vocal avant lecture…'
              : 'Préparation de la voix sur le CoreS3…'
            : 'Lecture vocale en cours sur le CoreS3…';
        bar.append(el('span', '', label));
        const stopBtn = el('button', 'vk-btn-danger vk-btn-sm', 'STOP');
        stopBtn.type = 'button';
        stopBtn.addEventListener('click', () => actions.stopImmediate());
        bar.append(stopBtn);
        extras.append(bar);
      }

      const styleDetails = el('details', 'vk-details');
      styleDetails.append(el('summary', '', 'Style et accent'));
      const grid = el('div', 'vk-adv-grid');

      const styleWrap = el('label', 'vk-adv-field');
      styleWrap.append(el('span', '', 'Style vocal'));
      const styleSel = el('select', 'vk-adv-input');
      STYLE_OPTIONS.forEach((opt) => {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        o.selected = opt.value === cfg.style;
        styleSel.append(o);
      });
      styleSel.addEventListener('change', () => actions.updateDraftField('style', styleSel.value));
      styleWrap.append(styleSel);

      const accentWrap = el('label', 'vk-adv-field');
      accentWrap.append(el('span', '', 'Accent souhaité (optionnel)'));
      const accentInput = el('input', 'vk-adv-input');
      accentInput.type = 'text';
      accentInput.maxLength = 64;
      accentInput.placeholder = 'Ex. suisse romand, britannique doux…';
      accentInput.value = cfg.accent || '';
      accentInput.addEventListener('change', () => actions.updateDraftField('accent', accentInput.value.trim()));
      accentWrap.append(accentInput);

      grid.append(styleWrap, accentWrap);
      styleDetails.append(grid);
      extras.append(styleDetails);
      return;
    }

    if (tab === 'personality') {
      // Bloc compact d'instructions personnalisées
      extras.append(buildInstructionsCard(state, caps));

      // Avertissement spécifique VoiceKit : redémarrage nécessaire après modification des instructions
      const promptDiffersFromApplied =
        Boolean(state.appliedConfig) && (cfg.systemPrompt || '') !== (state.appliedConfig.systemPrompt || '');
      if (state.promptRequiresReboot || promptDiffersFromApplied) {
        const warn = el(
          'div',
          'vk-inline-banner is-warn',
          'Enregistre tes réglages puis redémarre le CoreS3 pour activer ces nouvelles instructions en conversation.'
        );
        extras.append(warn);
      }

      // Badge discret si le profil sélectionné a été modifié localement
      const profiles = state.profilesManager ? state.profilesManager.getAllProfiles() : [];
      const profileStatus = getActiveProfileStatus(cfg, profiles);
      if (profileStatus.isModified) {
        extras.append(el('span', 'vk-profile-modified-badge', profileStatus.modifiedLabel));
      }

      // Section dépliable : Identité de l'assistant (migrée du mode Expert)
      const identityDetails = el('details', 'vk-details');
      identityDetails.append(el('summary', '', 'Identité de l’assistant'));
      const idGrid = el('div', 'vk-adv-grid');

      const nameWrap = el('label', 'vk-adv-field');
      nameWrap.append(el('span', '', 'Nom de l’assistant'));
      const nameInput = el('input', 'vk-adv-input');
      nameInput.type = 'text';
      nameInput.maxLength = 64;
      nameInput.value = cfg.assistantName || '';
      nameInput.addEventListener('change', () => {
        const trimmed = nameInput.value.trim();
        if (trimmed) actions.updateDraftField('assistantName', trimmed);
      });
      nameWrap.append(nameInput);

      const roleWrap = el('label', 'vk-adv-field');
      roleWrap.append(el('span', '', 'Rôle / courte description'));
      const roleInput = el('input', 'vk-adv-input');
      roleInput.type = 'text';
      roleInput.maxLength = 128;
      roleInput.value = cfg.role || '';
      roleInput.addEventListener('change', () => actions.updateDraftField('role', roleInput.value.trim()));
      roleWrap.append(roleInput);

      idGrid.append(nameWrap, roleWrap);
      identityDetails.append(idGrid);
      extras.append(identityDetails);

      // Section dépliable : gestion des profils personnalisés sur ce PC
      extras.append(buildProfilesManagerDetails(state));
      return;
    }

    if (tab === 'listening') {
      const details = el('details', 'vk-details');
      details.id = 'simple-listening-details';
      details.append(el('summary', '', 'Réglages détaillés'));

      if (connected && ds) {
        const rmsRow = el('div', 'vk-extra-row');
        const rmsPill = el(
          'span',
          `vk-rms-pill${ds.micClipping ? ' is-warn' : ''}`,
          `Niveau micro temps réel : ${ds.micLevelRms || 0} RMS${ds.micClipping ? ' · SATURATION' : ''}`
        );
        rmsRow.append(rmsPill);
        details.append(rmsRow);
      }

      details.append(buildMicDetailsGrid(cfg));

      const recBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Valeurs recommandées VoiceKit');
      recBtn.type = 'button';
      recBtn.disabled = configsEqual({ ...cfg, mic: { ...RECOMMENDED_MIC_CONFIG } }, cfg);
      recBtn.addEventListener('click', () => actions.resetMicDefaults());
      details.append(recBtn);
      extras.append(details);
      return;
    }

    if (tab === 'audio') {
      const row = el('div', 'vk-extra-row');
      const toneBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Tester le haut-parleur');
      toneBtn.type = 'button';
      toneBtn.disabled = !connected;
      toneBtn.title = connected
        ? 'Joue un bip de test sur le haut-parleur du CoreS3.'
        : 'Connecte le CoreS3 pour tester le haut-parleur.';
      toneBtn.addEventListener('click', () => actions.testTone());
      row.append(toneBtn);
      extras.append(row);
      return;
    }

    if (tab === 'actions') {
      const preview = el('div', 'vk-future-card');
      preview.append(el('span', 'vk-future-tag', 'Aperçu · Prochaine version'));
      preview.append(
        el(
          'p',
          'vk-future-example',
          'Quand je dis « Allume la lumière », mon assistant allume la lumière.'
        )
      );
      extras.append(preview);
      return;
    }

    if (tab === 'connection') {
      const row = el('div', 'vk-extra-row');
      const connBtn = el(
        'button',
        `${connected ? 'vk-btn-ghost' : 'vk-btn-primary'} vk-btn-sm`,
        connected ? 'Déconnecter' : 'Connecter'
      );
      connBtn.type = 'button';
      connBtn.disabled = Boolean(state.flashingActive);
      connBtn.addEventListener('click', () => actions.toggleConnect());
      row.append(connBtn);

      const refreshBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Actualiser');
      refreshBtn.type = 'button';
      refreshBtn.disabled = !connected || Boolean(state.flashingActive);
      refreshBtn.addEventListener('click', () => actions.refreshFromDevice());
      row.append(refreshBtn);

      const fwBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Installer / mettre à jour le firmware');
      fwBtn.type = 'button';
      fwBtn.addEventListener('click', () => actions.openFirmwareDialog());
      row.append(fwBtn);

      extras.append(row);

      const techDetails = el('details', 'vk-details');
      techDetails.id = 'simple-connection-tech';
      techDetails.append(el('summary', '', 'Informations techniques'));
      const grid = el('div', 'vk-kv-grid');
      const geminiInfo = caps.providers?.find((p) => p.value === 'gemini');
      const openaiInfo = caps.providers?.find((p) => p.value === 'openai');
      const techItems = [
        ['Carte', connected && state.deviceInfo?.board ? state.deviceInfo.board : '—'],
        ['Signal Wi-Fi (RSSI)', connected && ds?.wifiConnected ? `${ds.rssiDbm} dBm` : '—'],
        ['Version firmware', connected && state.deviceInfo?.version ? `v${state.deviceInfo.version}` : '—'],
        ['Version VoiceKit', connected && state.deviceInfo?.voiceKitVersion ? `v${state.deviceInfo.voiceKitVersion}` : '—'],
        ['Protocole', connected ? state.deviceInfo?.protocolVersion || 'NDJSON v1' : '—'],
        ['Session IA', connected && ds?.sessionState ? ds.sessionState : '—'],
        ['Modèle Gemini', geminiInfo?.model || '—'],
        ['Modèle OpenAI', openaiInfo?.model || '—'],
      ];
      techItems.forEach(([k, v]) => {
        const box = el('div', 'vk-kv-item');
        box.append(el('span', 'vk-kv-k', k), el('strong', 'vk-kv-v', v));
        grid.append(box);
      });
      techDetails.append(grid);
      techDetails.append(
        el(
          'p',
          'vk-subtle-note',
          'Sécurité : les clés API et le mot de passe Wi-Fi restent protégés dans firmware/include/secrets.h sur le CoreS3 et ne sont jamais transmis au navigateur.'
        )
      );
      extras.append(techDetails);
      return;
    }

    if (tab === 'advanced') {
      // 1. Réglages détaillés du microphone
      const vadDetails = el('details', 'vk-details');
      vadDetails.append(el('summary', '', 'Réglages détaillés du microphone'));
      vadDetails.append(buildMicDetailsGrid(cfg));
      const resetMicBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Valeurs recommandées VoiceKit');
      resetMicBtn.type = 'button';
      resetMicBtn.addEventListener('click', () => actions.resetMicDefaults());
      vadDetails.append(resetMicBtn);
      extras.append(vadDetails);

      // 2. Instructions système (prompt effectif complet transmis au fournisseur)
      const promptDetails = el('details', 'vk-details');
      promptDetails.append(el('summary', '', 'Instructions système complètes (prompt effectif)'));
      promptDetails.append(el('pre', 'vk-prompt-box', buildEffectivePromptPreview(cfg)));
      extras.append(promptDetails);

      // 3. Diagnostics complets + durées commandes USB
      const m = state.diagnosticsManager.getMetrics();
      const cmdSummary = state.diagnosticsManager.getCommandSummary();
      const diagDetails = el('details', 'vk-details');
      diagDetails.append(el('summary', '', 'Diagnostics'));
      const diagGrid = el('div', 'vk-kv-grid');
      const diagItems = [
        ['Firmware', m ? `v${m.studioVersion}` : '—'],
        ['VoiceKit', m ? `v${m.voiceKitVersion}` : '—'],
        ['Temps de fonctionnement', m ? formatUptime(m.uptimeMs) : '—'],
        ['Latence réponse', m && m.responseLatencyMs >= 0 ? `${m.responseLatencyMs} ms` : 'N/D'],
        ['Durée moy. voice.update()', m ? `${m.avgVoiceUpdateUs} µs` : '—'],
        ['Reconnexions', m ? String(m.reconnectCount) : '—'],
        ['Erreurs cumulées', m ? String(m.errorCount) : '—'],
        ['Dernière erreur', m && m.lastError ? m.lastError : 'Aucune'],
        ['Commandes USB (moy. / max)', cmdSummary.count > 0 ? `${cmdSummary.avgMs} ms / ${cmdSummary.maxMs} ms` : '—'],
        ['Dernier apply_config', cmdSummary.lastApplyMs !== null ? `${cmdSummary.lastApplyMs} ms` : '—'],
      ];
      diagItems.forEach(([k, v]) => {
        const box = el('div', 'vk-kv-item');
        box.append(el('span', 'vk-kv-k', k), el('strong', 'vk-kv-v', v));
        diagGrid.append(box);
      });
      diagDetails.append(diagGrid);
      const diagRow = el('div', 'vk-extra-row');
      const refDiag = el('button', 'vk-btn-ghost vk-btn-sm', 'Actualiser');
      refDiag.type = 'button';
      refDiag.disabled = !connected;
      refDiag.addEventListener('click', () => actions.refreshDiagnostics());
      const copyDiag = el('button', 'vk-btn-ghost vk-btn-sm', 'Copier le diagnostic');
      copyDiag.type = 'button';
      copyDiag.addEventListener('click', () => actions.copyDiagnostics());
      const expDiag = el('button', 'vk-btn-ghost vk-btn-sm', 'Exporter le diagnostic');
      expDiag.type = 'button';
      expDiag.addEventListener('click', () => actions.exportDiagnostics());
      diagRow.append(refDiag, copyDiag, expDiag);
      diagDetails.append(diagRow);
      extras.append(diagDetails);

      // 4. Mémoire
      const memDetails = el('details', 'vk-details');
      memDetails.append(el('summary', '', 'Mémoire'));
      const memGrid = el('div', 'vk-kv-grid');
      const memItems = [
        ['RAM libre', m ? formatBytes(m.freeHeapBytes) : '—'],
        ['Min RAM libre', m ? formatBytes(m.minFreeHeapBytes) : '—'],
        ['Plus grand bloc', m ? formatBytes(m.largestFreeBlockBytes) : '—'],
        ['DMA libre', m ? formatBytes(m.freeDmaBytes) : '—'],
        ['PSRAM libre', m ? formatBytes(m.freePsramBytes) : '—'],
        ['Tâches FreeRTOS', m ? String(m.taskCount) : '—'],
      ];
      memItems.forEach(([k, v]) => {
        const box = el('div', 'vk-kv-item');
        box.append(el('span', 'vk-kv-k', k), el('strong', 'vk-kv-v', v));
        memGrid.append(box);
      });
      memDetails.append(memGrid);
      extras.append(memDetails);

      // 5. Journaux (filtrables + Effacer)
      const logDetails = el('details', 'vk-details');
      logDetails.append(el('summary', '', 'Journaux'));
      const filterRow = el('div', 'vk-extra-row');
      filterRow.style.marginTop = '8px';
      [
        ['all', 'Tous'],
        ['error', 'Erreurs'],
        ['warn', 'Avertissements'],
      ].forEach(([lvl, lbl]) => {
        const fBtn = el('button', 'vk-chip-btn', lbl);
        fBtn.type = 'button';
        fBtn.setAttribute('aria-pressed', String(state.logFilter === lvl));
        fBtn.addEventListener('click', () => actions.setLogFilter(lvl));
        filterRow.append(fBtn);
      });
      const clearBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Effacer');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', () => actions.clearLogs());
      filterRow.append(clearBtn);
      logDetails.append(filterRow);

      const logList = el('ul', 'vk-log-list');
      const logs = state.diagnosticsManager.getLogs(state.logFilter).slice(0, 40);
      if (logs.length === 0) {
        logList.append(el('li', 'vk-log-empty', 'Aucun événement enregistré.'));
      } else {
        logs.forEach((entry) => {
          const li = el('li', `vk-log-${entry.level}`, `${entry.time} [${entry.source}] ${entry.message}`);
          logList.append(li);
        });
      }
      logDetails.append(logList);
      extras.append(logDetails);

      // 6. Import, export et restauration
      const ioDetails = el('details', 'vk-details');
      ioDetails.append(el('summary', '', 'Import, export et restauration'));
      const ioRow = el('div', 'vk-extra-row');
      ioRow.style.marginTop = '8px';
      const impBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Importer un profil JSON');
      impBtn.type = 'button';
      impBtn.addEventListener('click', () => actions.importProfile());
      const expBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Exporter la configuration');
      expBtn.type = 'button';
      expBtn.addEventListener('click', () => actions.exportCurrentProfile());
      const cfgActions = computeConfigActionStates({
        connected,
        draftConfig: cfg,
        appliedConfig: state.appliedConfig,
        savedConfig: state.savedConfig,
        syncUncertain: Boolean(state.syncUncertain),
        syncPhase: state.syncState?.phase || 'idle',
      });
      const restBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Restaurer les réglages enregistrés');
      restBtn.type = 'button';
      restBtn.disabled = !cfgActions.canRestore || Boolean(state.configBusy);
      restBtn.title = cfgActions.restoreReason;
      restBtn.addEventListener('click', () => actions.restoreConfig());
      const resetDefBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Valeurs par défaut');
      resetDefBtn.type = 'button';
      resetDefBtn.addEventListener('click', () => {
        fieldEditor.openConfirm(
          {
            title: 'Réinitialiser aux valeurs par défaut',
            message: 'Revenir aux réglages d’usine (Oscar) en mémoire vive ? Tes réglages enregistrés sur le CoreS3 ne seront pas écrasés tant que tu ne cliques pas sur Enregistrer.',
            confirmLabel: 'Réinitialiser',
            cancelLabel: 'Annuler',
            onConfirm: () => actions.resetToDefaults(),
          },
          resetDefBtn
        );
      });
      ioRow.append(impBtn, expBtn, restBtn, resetDefBtn);
      ioDetails.append(ioRow);
      extras.append(ioDetails);
    }
  }

  function render(state) {
    const caps = resolveCapabilities(state);
    lastRenderState = state;
    lastRenderCaps = caps;

    renderHeader(state);
    renderTabs(state);

    const phraseContainer = document.getElementById('simple-phrase');
    const tokens = getSentenceTokensForTab(state.simpleTab);
    renderSentence(phraseContainer, tokens, {
      state,
      caps,
      onEdit: (token, anchorEl) => openTokenEditor(state, caps, token, anchorEl),
      onAction: (actionName) => {
        if (actionName === 'preview-voice') actions.testVoice();
      },
    });

    renderTabExtras(state, caps);
    renderSimpleLivePanel(state, getLiveElements());
  }

  function renderChromeOnly(state) {
    lastRenderState = state;
    renderHeader(state);
    renderSimpleLivePanel(state, getLiveElements());
  }

  return {
    render,
    renderChromeOnly,
    openConfirm: (opts, anchorEl) => fieldEditor.openConfirm(opts, anchorEl),
    closeEditor: () => fieldEditor.close(false),
  };
}
