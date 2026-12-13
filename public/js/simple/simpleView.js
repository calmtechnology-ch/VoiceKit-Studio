/**
 * Vue principale du Mode Simple (VoiceKit Studio v0.2.0 — Interactive Configuration).
 * Partage strictement le même état, le même client série, les mêmes validations,
 * les mêmes profils et les mêmes diagnostics que le Mode Expert.
 */

import {
  RECOMMENDED_MIC_CONFIG,
  buildEffectivePromptPreview,
  configsEqual,
} from '../configuration.js';
import {
  applyProviderSwitch,
  resolveCapabilities,
} from './capabilityResolver.js';
import { createFieldEditor } from './fieldEditor.js';
import { ensureWaveBars, renderSimpleLivePanel } from './livePanel.js';
import { SIMPLE_TABS, getSentenceTokensForTab } from './sentenceDefinitions.js';
import { renderSentence } from './sentenceRenderer.js';

const LOGO_WAVE_HEIGHTS = [12, 25, 38, 20, 29, 12];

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
  let volumeDebounceTimer = null;

  function getLiveElements() {
    return {
      stateBadge: document.getElementById('simple-live-state'),
      syncBadge: document.getElementById('simple-sync-badge'),
      summaryEl: document.getElementById('simple-summary'),
      mainVoiceBtn: document.getElementById('simple-voice-btn'),
      btnTry: document.getElementById('simple-btn-try'),
      btnSave: document.getElementById('simple-btn-save'),
      btnRestore: document.getElementById('simple-btn-restore'),
      infoEl: document.getElementById('simple-info'),
      deviceBtn: document.getElementById('simple-device'),
      deviceWave: document.getElementById('simple-device-wave'),
      deviceMode: document.getElementById('simple-device-mode'),
      deviceScreen: document.getElementById('simple-device-screen'),
      deviceMeterBar: document.getElementById('simple-device-meter'),
    };
  }

  function handleFieldCommit(state, token, newValue) {
    const field = token.field;
    if (!field || field === 'interactionEnd') return;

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
        notice: `Volume réglé à ${vol} %. Clique sur Essayer ou Enregistrer pour appliquer durablement.`,
      });
      return;
    }

    if (field === 'muted') {
      const muted = Boolean(newValue);
      actions.updateDraftField('muted', muted, {
        immediateAudioPatch: state.connectionState === 'connected' ? { muted } : null,
        notice: muted ? 'Haut-parleur réglé sur muet.' : 'Haut-parleur activé.',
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
      onLiveInput:
        token.field === 'volume' && state.connectionState === 'connected'
          ? (vol) => {
              if (volumeDebounceTimer) clearTimeout(volumeDebounceTimer);
              volumeDebounceTimer = setTimeout(() => {
                actions.livePreviewVolume(vol);
              }, 140);
            }
          : null,
      onCommit: (nextVal) => handleFieldCommit(state, token, nextVal),
    };

    fieldEditor.open(spec, anchorEl);
  }

  function renderHeader(state) {
    const logoWave = document.getElementById('simple-logo-wave');
    ensureWaveBars(logoWave, LOGO_WAVE_HEIGHTS);

    const connected = state.connectionState === 'connected';
    const connecting = state.connectionState === 'connecting';
    const ds = state.deviceStatus;

    // Sélecteur de mode Simple / Expert
    const btnSimple = document.getElementById('mode-btn-simple');
    const btnExpert = document.getElementById('mode-btn-expert');
    if (btnSimple) btnSimple.setAttribute('aria-pressed', String(state.uiMode === 'simple'));
    if (btnExpert) btnExpert.setAttribute('aria-pressed', String(state.uiMode === 'expert'));

    // Sélecteur de profil dans l'en-tête
    const profileSel = document.getElementById('simple-profile-select');
    if (profileSel) {
      const profiles = state.profilesManager.getAllProfiles();
      const currentName = state.draftConfig.profileName;
      const frag = document.createDocumentFragment();
      let matched = false;
      profiles.forEach((item, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = item.builtIn ? item.config.profileName : `${item.config.profileName} (local)`;
        if (item.config.profileName === currentName && !matched) {
          opt.selected = true;
          matched = true;
        }
        frag.appendChild(opt);
      });
      if (!matched) {
        const customOpt = document.createElement('option');
        customOpt.value = '__current__';
        customOpt.textContent = `${currentName || 'Personnalisé'} (actif)`;
        customOpt.selected = true;
        frag.prepend(customOpt);
      }
      profileSel.replaceChildren(frag);
    }

    // État USB réel
    const usbEl = document.getElementById('simple-usb-status');
    if (usbEl) {
      usbEl.textContent = connected
        ? 'CoreS3 connecté'
        : connecting
        ? 'Connexion en cours'
        : 'CoreS3 déconnecté';
      usbEl.dataset.tone = connected ? 'good' : connecting ? 'warn' : 'off';
    }

    // État Wi-Fi réel
    const wifiEl = document.getElementById('simple-wifi-status');
    if (wifiEl) {
      if (!connected || !ds) {
        wifiEl.textContent = 'Wi-Fi non lu';
        wifiEl.dataset.tone = 'off';
      } else if (ds.wifiConnected) {
        wifiEl.textContent = `Wi-Fi connecté (${ds.rssiDbm} dBm)`;
        wifiEl.dataset.tone = 'good';
      } else {
        wifiEl.textContent = 'Wi-Fi indisponible';
        wifiEl.dataset.tone = 'warn';
      }
    }

    // Bouton Connecter / Déconnecter
    const connectBtn = document.getElementById('simple-btn-connect');
    if (connectBtn) {
      connectBtn.textContent = connected ? 'Déconnecter' : connecting ? 'Connexion…' : 'Connecter le CoreS3';
      connectBtn.disabled = connecting;
      connectBtn.classList.toggle('vk-btn-primary', !connected);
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
              ? 'Connexion au fournisseur IA avant lecture…'
              : 'Préparation de la voix sur le CoreS3…'
            : 'Lecture vocale en cours sur le CoreS3…';
        bar.append(el('span', '', label));
        const stopBtn = el('button', 'vk-btn-danger vk-btn-sm', 'STOP');
        stopBtn.type = 'button';
        stopBtn.addEventListener('click', () => actions.stopImmediate());
        bar.append(stopBtn);
        extras.append(bar);
      }

      const note = el(
        'p',
        'vk-subtle-note',
        caps.catalogVerified
          ? 'Le fournisseur et la voix sont natifs VoiceKit ; la langue, le style, le ton et l’accent sont transmis en directives vocales.'
          : 'Catalogue local affiché hors connexion (non vérifié sur le matériel). Connecte le CoreS3 pour vérifier les clés API et les voix.'
      );
      extras.append(note);
      return;
    }

    if (tab === 'personality') {
      // Bandeau redémarrage nécessaire si prompt modifié ou flag firmware actif
      const promptDiffersFromApplied =
        Boolean(state.appliedConfig) && (cfg.systemPrompt || '') !== (state.appliedConfig.systemPrompt || '');
      if (state.promptRequiresReboot || promptDiffersFromApplied) {
        const warn = el(
          'div',
          'vk-inline-banner is-warn',
          'Enregistre les réglages puis redémarre le CoreS3 pour activer cette personnalité en conversation (limitation VoiceKit v0.6.7.2).'
        );
        extras.append(warn);
      }

      // Accès rapide aux 6 profils existants (+ profils personnalisés)
      const strip = el('div', 'vk-profile-strip');
      strip.append(el('span', 'vk-strip-label', 'Profils rapides :'));
      const profiles = state.profilesManager.getAllProfiles();
      profiles.forEach((item, idx) => {
        const pBtn = el('button', 'vk-chip-btn', item.config.profileName);
        pBtn.type = 'button';
        pBtn.setAttribute('aria-pressed', String(item.config.profileName === cfg.profileName));
        pBtn.addEventListener('click', () => actions.loadProfileByIndex(idx));
        strip.append(pBtn);
      });
      extras.append(strip);

      // Section dépliable : prompt effectif
      const details = el('details', 'vk-details');
      details.append(el('summary', '', 'Consulter les instructions système effectives'));
      const pre = el('pre', 'vk-prompt-box', buildEffectivePromptPreview(cfg));
      details.append(pre);
      extras.append(details);
      return;
    }

    if (tab === 'listening') {
      const row = el('div', 'vk-extra-row');
      const recBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Valeurs recommandées VoiceKit');
      recBtn.type = 'button';
      recBtn.disabled = configsEqual({ ...cfg, mic: { ...RECOMMENDED_MIC_CONFIG } }, cfg);
      recBtn.addEventListener('click', () => actions.resetMicDefaults());
      row.append(recBtn);
      extras.append(row);

      extras.append(
        el(
          'p',
          'vk-subtle-note',
          'Le rejet du silence filtre localement les captures vides après le 2e appui (ce n’est pas une détection automatique de fin de phrase). Les modes Wake Word, conversation continue et maintien du bouton ne sont pas encore supportés par ce firmware.'
        )
      );
      return;
    }

    if (tab === 'audio') {
      const row = el('div', 'vk-extra-row');
      const toneBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Test du haut-parleur (bip matériel)');
      toneBtn.type = 'button';
      toneBtn.disabled = !connected;
      toneBtn.addEventListener('click', () => actions.testTone());
      row.append(toneBtn);

      const rms = connected && ds ? ds.micLevelRms || 0 : null;
      const rmsText =
        rms === null
          ? 'Niveau micro : hors ligne'
          : `Niveau micro réel : ${rms} RMS${ds?.micClipping ? ' (SATURATION)' : ''}`;
      const rmsSpan = el('span', 'vk-rms-pill', rmsText);
      if (connected && ds?.micClipping) rmsSpan.classList.add('is-warn');
      row.append(rmsSpan);
      extras.append(row);

      extras.append(
        el(
          'p',
          'vk-subtle-note',
          'Note : VoiceKit v0.6.7.2 ne propose ni réglage natif de vitesse de parole ni gain matériel du microphone ES7210.'
        )
      );
      return;
    }

    if (tab === 'actions') {
      const preview = el('div', 'vk-future-card');
      preview.append(el('span', 'vk-future-tag', 'Aperçu futur · Non disponible'));
      preview.append(
        el(
          'p',
          'vk-future-example',
          'Exemple envisagé : « Quand je dis “Allume la lumière”, le CoreS3 doit activer une sortie et répondre “C’est fait”. »'
        )
      );
      preview.append(
        el(
          'p',
          'vk-subtle-note',
          'Aucune sortie GPIO, commande MQTT ou règle domotique n’est exposée par le firmware actuel. Cette rubrique est réservée aux évolutions futures.'
        )
      );
      extras.append(preview);
      return;
    }

    if (tab === 'connection') {
      const row = el('div', 'vk-extra-row');
      const connBtn = el('button', 'vk-btn-primary vk-btn-sm', connected ? 'Déconnecter' : 'Connecter le CoreS3');
      connBtn.type = 'button';
      connBtn.addEventListener('click', () => actions.toggleConnect());
      row.append(connBtn);

      const refreshBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Actualiser les informations');
      refreshBtn.type = 'button';
      refreshBtn.disabled = !connected;
      refreshBtn.addEventListener('click', () => actions.refreshFromDevice());
      row.append(refreshBtn);
      extras.append(row);

      extras.append(
        el(
          'p',
          'vk-subtle-note',
          'Sécurité : les clés API et le mot de passe Wi-Fi restent uniquement dans firmware/include/secrets.h sur le CoreS3 et ne sont jamais transmis au navigateur ni enregistrés dans les profils.'
        )
      );
      return;
    }

    if (tab === 'advanced') {
      // 1. Paramètres avancés de capture (VAD)
      const vadDetails = el('details', 'vk-details');
      vadDetails.append(el('summary', '', 'Paramètres avancés de capture microphone (VAD)'));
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
      vadDetails.append(vadGrid);
      const resetMicBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Valeurs recommandées VoiceKit');
      resetMicBtn.type = 'button';
      resetMicBtn.addEventListener('click', () => actions.resetMicDefaults());
      vadDetails.append(resetMicBtn);
      extras.append(vadDetails);

      // 2. Instructions système effectives
      const promptDetails = el('details', 'vk-details');
      promptDetails.append(el('summary', '', 'Instructions système effectives'));
      promptDetails.append(el('pre', 'vk-prompt-box', buildEffectivePromptPreview(cfg)));
      extras.append(promptDetails);

      // 3. Diagnostics & mémoire temps réel
      const diagDetails = el('details', 'vk-details');
      diagDetails.append(el('summary', '', 'Diagnostics et mémoire du CoreS3'));
      const m = state.diagnosticsManager.getMetrics();
      const diagGrid = el('div', 'vk-kv-grid');
      const items = [
        ['Firmware', m ? `v${m.studioVersion}` : '—'],
        ['VoiceKit', m ? `v${m.voiceKitVersion}` : '—'],
        ['Uptime', m ? formatUptime(m.uptimeMs) : '—'],
        ['RAM libre', m ? formatBytes(m.freeHeapBytes) : '—'],
        ['Min RAM libre', m ? formatBytes(m.minFreeHeapBytes) : '—'],
        ['Plus grand bloc', m ? formatBytes(m.largestFreeBlockBytes) : '—'],
        ['DMA libre', m ? formatBytes(m.freeDmaBytes) : '—'],
        ['PSRAM libre', m ? formatBytes(m.freePsramBytes) : '—'],
        ['Tâches FreeRTOS', m ? String(m.taskCount) : '—'],
        ['Latence réponse', m && m.responseLatencyMs >= 0 ? `${m.responseLatencyMs} ms` : 'N/D'],
      ];
      items.forEach(([k, v]) => {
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
      const expDiag = el('button', 'vk-btn-ghost vk-btn-sm', 'Exporter le diagnostic (sans secrets)');
      expDiag.type = 'button';
      expDiag.addEventListener('click', () => actions.exportDiagnostics());
      diagRow.append(refDiag, expDiag);
      diagDetails.append(diagRow);
      extras.append(diagDetails);

      // 4. Journaux série
      const logDetails = el('details', 'vk-details');
      logDetails.append(el('summary', '', 'Journaux série récents'));
      const logList = el('ul', 'vk-log-list');
      const logs = state.diagnosticsManager.getLogs('all').slice(0, 20);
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

      // 5. Import / Export & Mode Expert
      const toolsRow = el('div', 'vk-extra-row');
      const impBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Importer un profil JSON');
      impBtn.type = 'button';
      impBtn.addEventListener('click', () => actions.importProfile());
      const expBtn = el('button', 'vk-btn-ghost vk-btn-sm', 'Exporter la configuration');
      expBtn.type = 'button';
      expBtn.addEventListener('click', () => actions.exportCurrentProfile());
      const expertBtn = el('button', 'vk-btn-primary vk-btn-sm', 'Ouvrir le mode Expert');
      expertBtn.type = 'button';
      expertBtn.addEventListener('click', () => actions.setUiMode('expert'));
      toolsRow.append(impBtn, expBtn, expertBtn);
      extras.append(toolsRow);
    }
  }

  function render(state) {
    const caps = resolveCapabilities(state);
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
        else if (actionName === 'switch-expert') actions.setUiMode('expert');
      },
    });

    renderTabExtras(state, caps);
    renderSimpleLivePanel(state, getLiveElements());
  }

  function renderChromeOnly(state) {
    renderHeader(state);
    renderSimpleLivePanel(state, getLiveElements());
  }

  return {
    render,
    renderChromeOnly,
    closeEditor: () => fieldEditor.close(false),
  };
}
