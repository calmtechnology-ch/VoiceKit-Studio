/**
 * Rendu des 8 vues centrales, des badges latéraux et de l'aperçu CoreS3 en direct.
 * N'affiche que des valeurs réellement reçues du CoreS3 pour les états matériel/réseau.
 */

import {
  MAX_SYSTEM_PROMPT_LENGTH,
  SUPPORTED_LANGUAGES,
  buildEffectivePromptPreview,
  computeSyncStatus,
  normalizeProvider,
} from './configuration.js';

export const TAB_META = {
  dashboard: {
    title: 'Tableau de bord',
    subtitle: "Vue d'ensemble, procédure de démarrage et synchronisation avec le CoreS3.",
  },
  ai: {
    title: 'Intelligence artificielle',
    subtitle: 'Sélection du fournisseur (Gemini Live / OpenAI Realtime), modèle actif et état de session.',
  },
  voice: {
    title: 'Voix et langue',
    subtitle: 'Catalogue des voix VoiceKit, paramètres acoustiques/textuels et écoute directe sur le CoreS3.',
  },
  personality: {
    title: 'Personnalité',
    subtitle: "Identité de l'assistant, instructions système et aperçu des consignes transmises au fournisseur.",
  },
  audio: {
    title: 'Audio',
    subtitle: 'Volume haut-parleur, test sonore et paramètres réels de capture microphone (VAD VoiceKit).',
  },
  interaction: {
    title: 'Interaction',
    subtitle: 'Mode Push-to-Talk à deux clics synchronisé entre le navigateur et l’écran tactile du CoreS3.',
  },
  profiles: {
    title: 'Profils',
    subtitle: 'Profils JSON préconfigurés et personnalisés (chargement, duplication, import/export sans secrets).',
  },
  diagnostics: {
    title: 'Diagnostics',
    subtitle: 'Métriques matérielles temps réel du CoreS3 et journal horodaté filtrable.',
  },
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function genderLabel(g) {
  if (g === 'feminine') return 'Féminine';
  if (g === 'masculine') return 'Masculine';
  if (g === 'neutral') return 'Neutre';
  return g || '—';
}

function providerLabel(p) {
  const canonical = normalizeProvider(p);
  if (canonical === 'openai') return 'OpenAI Realtime';
  if (canonical === 'gemini') return 'Google Gemini Live';
  return p || '—';
}

function langLabel(code) {
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? found.label : code || '—';
}

export function renderChrome(state) {
  const connected = state.connectionState === 'connected';
  const status = state.deviceStatus;

  // Sidebar status
  const usbEl = document.getElementById('sidebar-usb');
  if (usbEl) {
    usbEl.textContent = connected ? 'Connecté' : state.connectionState === 'connecting' ? 'Connexion…' : 'Déconnecté';
    usbEl.className = `badge ${connected ? 'badge-success' : state.connectionState === 'connecting' ? 'badge-warning' : 'badge-neutral'}`;
  }

  const wifiEl = document.getElementById('sidebar-wifi');
  if (wifiEl) {
    if (!connected || !status) {
      wifiEl.textContent = '—';
      wifiEl.className = 'badge badge-neutral';
    } else if (status.wifiConnected) {
      wifiEl.textContent = `Connecté (${status.rssiDbm} dBm)`;
      wifiEl.className = 'badge badge-success';
    } else if (!status.wifiConfigured) {
      wifiEl.textContent = 'Non configuré';
      wifiEl.className = 'badge badge-warning';
    } else {
      wifiEl.textContent = 'Déconnecté';
      wifiEl.className = 'badge badge-danger';
    }
  }

  const fwEl = document.getElementById('sidebar-fw');
  if (fwEl) fwEl.textContent = state.deviceInfo?.version ? `v${state.deviceInfo.version}` : '—';
  const vkEl = document.getElementById('sidebar-vk');
  if (vkEl) vkEl.textContent = state.deviceInfo?.voiceKitVersion ? `v${state.deviceInfo.voiceKitVersion}` : '—';

  // Topbar sync badge
  const syncStatus = computeSyncStatus({
    connected,
    draftConfig: state.draftConfig,
    appliedConfig: state.appliedConfig,
    savedConfig: state.savedConfig,
  });

  const syncEl = document.getElementById('sync-badge');
  if (syncEl) {
    const map = {
      unsynced: ['Non synchronisé', 'badge-neutral'],
      modified: ['Configuration modifiée', 'badge-warning'],
      applied: ['Appliquée temporairement (RAM)', 'badge-primary'],
      saved: ['Enregistrée sur le CoreS3', 'badge-success'],
    };
    const [label, cls] = map[syncStatus];
    syncEl.textContent = label;
    syncEl.className = `badge ${cls}`;
  }

  // Topbar buttons
  const btnConnect = document.getElementById('btn-connect');
  if (btnConnect) {
    btnConnect.textContent = connected ? 'Déconnecter' : 'Connecter le CoreS3';
    btnConnect.className = connected ? 'btn btn-secondary' : 'btn btn-primary';
  }
  const btnApply = document.getElementById('btn-apply');
  if (btnApply) btnApply.disabled = !connected;
  const btnSave = document.getElementById('btn-save');
  if (btnSave) btnSave.disabled = !connected;

  // Live CoreS3 panel (strictly real deviceStatus)
  const liveBadge = document.getElementById('live-state-badge');
  const stateCode = connected && status ? status.state : 'OFFLINE';
  const stateText = connected && status ? status.stateLabel : 'HORS LIGNE';

  const stateClass =
    stateCode === 'READY'
      ? 'ready'
      : stateCode === 'LISTENING'
      ? 'listening'
      : stateCode === 'SPEAKING'
      ? 'speaking'
      : stateCode === 'PROCESSING' || stateCode === 'WIFI_CONNECTING' || stateCode === 'AI_CONNECTING'
      ? 'connecting'
      : stateCode === 'ERROR'
      ? 'error'
      : '';

  if (liveBadge) {
    liveBadge.textContent = stateText;
    liveBadge.className = `badge ${
      stateCode === 'READY'
        ? 'badge-success'
        : stateCode === 'ERROR'
        ? 'badge-danger'
        : connected
        ? 'badge-primary'
        : 'badge-neutral'
    }`;
  }

  document.getElementById('cs3-name').textContent = connected && status ? status.assistantName : '—';
  document.getElementById('cs3-provider').textContent =
    connected && status ? (normalizeProvider(status.provider) === 'openai' ? 'OpenAI' : 'Gemini') : '—';
  const wifiDot = document.getElementById('cs3-wifi-dot');
  wifiDot.className = `cs3-wifi-dot ${connected && status ? (status.wifiConnected ? 'online' : 'offline') : ''}`;

  const pill = document.getElementById('cs3-state-pill');
  pill.textContent = stateText;
  pill.className = `cs3-state-pill ${stateClass}`;

  document.getElementById('cs3-vol').textContent =
    connected && status ? (status.muted ? 'MUET' : `${status.volume} %`) : '—';
  document.getElementById('cs3-voice').textContent = connected && status ? status.voice : '—';
  document.getElementById('cs3-session').textContent = connected && status ? status.sessionState : '—';
  document.getElementById('cs3-ind-mic').textContent =
    connected && status ? `Micro : ${status.micActive ? 'ACTIF' : 'inactif'}` : 'Micro : —';
  document.getElementById('cs3-ind-audio').textContent =
    connected && status ? `Audio : ${status.audioPlaying ? 'LECTURE' : 'inactif'}` : 'Audio : —';
  document.getElementById('cs3-info').textContent =
    connected && status ? status.infoLine || 'Prêt' : 'Connectez le CoreS3 en USB.';

  const rmsPct = connected && status ? Math.min(100, Math.round(((status.micLevelRms || 0) / 8000) * 100)) : 0;
  document.getElementById('cs3-meter-bar').style.width = `${rmsPct}%`;

  const mainLbl = document.getElementById('cs3-main-label');
  mainLbl.textContent =
    stateCode === 'LISTENING' ? 'TERMINER' : stateCode === 'SPEAKING' ? 'STOP' : 'PARLER';

  // Live action buttons
  document.getElementById('btn-live-test').disabled = !connected;
  document.getElementById('btn-live-talk').disabled = !connected || (status && status.micActive);
  document.getElementById('btn-live-finish').disabled = !connected || !(status && status.micActive);
  document.getElementById('btn-live-stop').disabled = !connected;

  // Mini event list
  const listEl = document.getElementById('live-events-list');
  const recent = state.diagnosticsManager.getLogs('all').slice(0, 12);
  listEl.innerHTML =
    recent.length === 0
      ? '<li class="help-text">Aucun événement reçu.</li>'
      : recent
          .map(
            (e) =>
              `<li class="${esc(e.level)}"><strong>${esc(e.time)}</strong> [${esc(e.source)}] ${esc(e.message)}</li>`
          )
          .join('');
}

export function renderActiveTab(state) {
  const meta = TAB_META[state.activeTab] || TAB_META.dashboard;
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.subtitle;

  document.querySelectorAll('#nav-menu .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
  });

  const container = document.getElementById('view-container');
  switch (state.activeTab) {
    case 'dashboard':
      container.innerHTML = renderDashboard(state);
      break;
    case 'ai':
      container.innerHTML = renderAi(state);
      break;
    case 'voice':
      container.innerHTML = renderVoice(state);
      break;
    case 'personality':
      container.innerHTML = renderPersonality(state);
      break;
    case 'audio':
      container.innerHTML = renderAudio(state);
      break;
    case 'interaction':
      container.innerHTML = renderInteraction(state);
      break;
    case 'profiles':
      container.innerHTML = renderProfiles(state);
      break;
    case 'diagnostics':
      container.innerHTML = renderDiagnostics(state);
      break;
  }
}

function renderDashboard(state) {
  const connected = state.connectionState === 'connected';
  const st = state.deviceStatus;
  const active = state.appliedConfig;

  const steps = [
    { label: 'Connecter le CoreS3 en USB', done: connected },
    { label: 'Vérifier la connexion Wi-Fi', done: Boolean(connected && st?.wifiConnected) },
    { label: 'Sélectionner le fournisseur IA', done: Boolean(connected && active?.provider) },
    { label: 'Choisir une voix', done: Boolean(connected && active?.voice) },
    { label: 'Tester la conversation', done: state.hasTestedConversation },
    { label: 'Enregistrer la configuration', done: Boolean(connected && state.savedConfig) },
  ];

  return `
    <div class="card">
      <h2>Procédure de démarrage</h2>
      <ol class="steps-list">
        ${steps
          .map(
            (s, i) =>
              `<li class="step-item ${s.done ? 'done' : ''}"><span class="step-num">${i + 1}</span><span>${esc(
                s.label
              )}</span></li>`
          )
          .join('')}
      </ol>
    </div>

    <div class="card">
      <h2>Résumé de la configuration active (valeurs reçues du CoreS3)</h2>
      ${
        !connected || !active
          ? '<p class="help-text">Connectez le CoreS3 pour lire sa configuration réelle. Aucune valeur fictive n’est affichée.</p>'
          : `<div class="kv-grid">
              <div class="kv-item"><span class="kv-key">Assistant</span><span class="kv-val">${esc(active.assistantName)}</span></div>
              <div class="kv-item"><span class="kv-key">Matériel</span><span class="kv-val">${esc(state.deviceInfo?.board || 'M5Stack-CoreS3')}</span></div>
              <div class="kv-item"><span class="kv-key">Fournisseur</span><span class="kv-val">${esc(providerLabel(active.provider))}</span></div>
              <div class="kv-item"><span class="kv-key">Langue</span><span class="kv-val">${esc(langLabel(active.language))}</span></div>
              <div class="kv-item"><span class="kv-key">Voix</span><span class="kv-val">${esc(active.voice)}</span></div>
              <div class="kv-item"><span class="kv-key">Volume</span><span class="kv-val">${active.muted ? 'Muet' : `${active.volume} %`}</span></div>
              <div class="kv-item"><span class="kv-key">Interaction</span><span class="kv-val">Push-to-Talk (2 clics)</span></div>
              <div class="kv-item"><span class="kv-key">Profil actif</span><span class="kv-val">${esc(active.profileName)}</span></div>
            </div>`
      }
      <div class="btn-row" style="margin-top: 14px;">
        <button class="btn btn-primary" data-action="connect">${connected ? 'Déconnecter' : 'Connecter le CoreS3'}</button>
        <button class="btn btn-secondary" data-action="read-config" ${!connected ? 'disabled' : ''}>Lire la configuration</button>
        <button class="btn btn-secondary" data-action="apply-config" ${!connected ? 'disabled' : ''}>Appliquer</button>
        <button class="btn btn-success" data-action="save-config" ${!connected ? 'disabled' : ''}>Enregistrer sur le CoreS3</button>
        <button class="btn btn-secondary" data-action="restore-config" ${!connected ? 'disabled' : ''}>Restaurer la configuration enregistrée</button>
      </div>
    </div>

    <div class="card">
      <h2>État réseau et clés API (secrets protégés sur le CoreS3)</h2>
      <div class="kv-grid">
        <div class="kv-item"><span class="kv-key">Wi-Fi configuré</span><span class="kv-val">${st ? (st.wifiConfigured ? 'Oui' : 'Non') : '—'}</span></div>
        <div class="kv-item"><span class="kv-key">Wi-Fi connecté</span><span class="kv-val">${st ? (st.wifiConnected ? `Oui (${st.rssiDbm} dBm)` : 'Non') : '—'}</span></div>
        <div class="kv-item"><span class="kv-key">Clé Gemini disponible</span><span class="kv-val">${st ? (st.geminiKeyAvailable ? 'Oui' : 'Non') : '—'}</span></div>
        <div class="kv-item"><span class="kv-key">Clé OpenAI disponible</span><span class="kv-val">${st ? (st.openaiKeyAvailable ? 'Oui' : 'Non') : '—'}</span></div>
      </div>
      <p class="help-text">Les clés API restent exclusivement dans <code>firmware/include/secrets.h</code> et ne sont jamais transmises au navigateur ni stockées en NVS.</p>
    </div>
  `;
}

function renderAi(state) {
  const connected = state.connectionState === 'connected';
  const caps = state.capabilities;
  const st = state.deviceStatus;
  const cfg = state.draftConfig;

  const providers = [
    {
      id: 'gemini',
      title: 'Google Gemini Live',
      model: caps?.providers?.gemini?.model || 'models/gemini-2.5-flash-native-audio-latest',
      keyAvailable: st ? st.geminiKeyAvailable : null,
    },
    {
      id: 'openai',
      title: 'OpenAI Realtime',
      model: caps?.providers?.openai?.model || 'gpt-realtime-2.1-mini',
      keyAvailable: st ? st.openaiKeyAvailable : null,
    },
  ];

  return `
    <div class="card">
      <h2>Sélection du fournisseur d'intelligence artificielle</h2>
      <p class="help-text">Le changement de fournisseur ferme proprement la session précédente, met à jour la liste des voix et ouvre la nouvelle session sans reflasher le CoreS3.</p>
      <div class="grid-2" style="margin-top: 12px;">
        ${providers
          .map((p) => {
            const selected = cfg.provider === p.id;
            const isActiveOnDevice = connected && st?.provider === p.id;
            return `
              <div class="provider-card ${selected ? 'selected' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <strong>${esc(p.title)}</strong>
                  <span class="badge ${p.keyAvailable === true ? 'badge-success' : p.keyAvailable === false ? 'badge-danger' : 'badge-neutral'}">
                    ${p.keyAvailable === true ? 'Clé disponible' : p.keyAvailable === false ? 'Clé absente' : 'Non vérifié'}
                  </span>
                </div>
                <div class="help-text">Modèle : <code>${esc(p.model)}</code></div>
                <div class="help-text">Session : <strong>${isActiveOnDevice ? esc(st.sessionState) : 'Inactive'}</strong></div>
                <div class="btn-row">
                  <button class="btn ${selected ? 'btn-primary' : 'btn-secondary'} btn-sm"
                          data-action="select-provider" data-provider="${p.id}"
                          ${connected && p.keyAvailable === false ? 'disabled' : ''}>
                    ${selected ? 'Sélectionné' : 'Choisir ce fournisseur'}
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
      ${
        st?.lastError
          ? `<div class="alert error" style="margin-top:12px;">Dernière erreur signalée par le CoreS3 : ${esc(st.lastError)}</div>`
          : ''
      }
      <div class="btn-row" style="margin-top: 14px;">
        <button class="btn btn-primary" data-action="apply-config" ${!connected ? 'disabled' : ''}>Appliquer le fournisseur sur le CoreS3</button>
      </div>
    </div>
  `;
}

function renderVoice(state) {
  const connected = state.connectionState === 'connected';
  const cfg = state.draftConfig;
  const catalog = state.voiceCatalog[cfg.provider] || [];
  const filtered =
    state.voiceGenderFilter === 'all'
      ? catalog
      : catalog.filter((v) => v.gender === state.voiceGenderFilter);

  return `
    <div class="card">
      <h2>Langue et paramètres vocaux</h2>
      <div class="grid-2">
        <div class="field">
          <label for="cfg-language">Langue <span class="badge badge-neutral">Directive textuelle</span></label>
          <select id="cfg-language" data-field="language">
            ${SUPPORTED_LANGUAGES.map(
              (l) => `<option value="${l.code}" ${cfg.language === l.code ? 'selected' : ''}>${esc(l.label)}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label for="cfg-style">Style d'élocution <span class="badge badge-neutral">Directive textuelle</span></label>
          <select id="cfg-style" data-field="style">
            <option value="natural" ${cfg.style === 'natural' ? 'selected' : ''}>Naturel</option>
            <option value="professional" ${cfg.style === 'professional' ? 'selected' : ''}>Professionnel</option>
            <option value="expressive" ${cfg.style === 'expressive' ? 'selected' : ''}>Expressif</option>
            <option value="narrative" ${cfg.style === 'narrative' ? 'selected' : ''}>Narratif</option>
          </select>
        </div>
        <div class="field">
          <label for="cfg-tone">Ton vocal <span class="badge badge-neutral">Directive textuelle</span></label>
          <select id="cfg-tone" data-field="tone">
            <option value="neutral" ${cfg.tone === 'neutral' ? 'selected' : ''}>Neutre</option>
            <option value="calm" ${cfg.tone === 'calm' ? 'selected' : ''}>Calme</option>
            <option value="warm" ${cfg.tone === 'warm' ? 'selected' : ''}>Chaleureux</option>
            <option value="cheerful" ${cfg.tone === 'cheerful' ? 'selected' : ''}>Enjoué</option>
            <option value="serious" ${cfg.tone === 'serious' ? 'selected' : ''}>Sérieux</option>
          </select>
        </div>
        <div class="field">
          <label for="cfg-accent">Accent souhaité (optionnel) <span class="badge badge-neutral">Directive textuelle</span></label>
          <input type="text" id="cfg-accent" data-field="accent" maxlength="64" value="${esc(cfg.accent)}" placeholder="Ex. suisse romand, britannique doux…" />
        </div>
      </div>
      <p class="help-text">
        <strong>Paramètres natifs du fournisseur</strong> : fournisseur (${esc(providerLabel(cfg.provider))}) et identifiant de voix.
        <strong>Directives textuelles VoiceKit</strong> : langue, style, ton et accent.
        <em>Note : VoiceKit v0.6.7.2 ne propose pas de paramètre natif de débit de parole.</em>
      </p>
    </div>

    <div class="card">
      <h2>Phrase d'essai sur le haut-parleur du CoreS3</h2>
      <div class="field">
        <label for="test-voice-text">Texte à prononcer</label>
        <input type="text" id="test-voice-text" value="${esc(state.testPhrase)}" />
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" data-action="test-voice" ${!connected ? 'disabled' : ''}>Écouter sur le CoreS3</button>
        <button class="btn btn-secondary" data-action="apply-config" ${!connected ? 'disabled' : ''}>Appliquer les paramètres vocaux</button>
      </div>
    </div>

    <div class="card">
      <h2>Voix disponibles pour ${esc(providerLabel(cfg.provider))} <span class="badge badge-primary">Natif fournisseur</span></h2>
      <div class="pill-filters">
        ${[
          ['all', 'Toutes'],
          ['feminine', 'Féminines'],
          ['masculine', 'Masculines'],
          ['neutral', 'Neutres'],
        ]
          .map(
            ([val, label]) =>
              `<button class="pill-btn ${state.voiceGenderFilter === val ? 'active' : ''}" data-action="filter-voice" data-gender="${val}">${label}</button>`
          )
          .join('')}
      </div>
      <div class="voice-grid">
        ${filtered
          .map(
            (v) => `
          <div class="voice-card ${cfg.voice === v.id ? 'selected' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong>${esc(v.id)}</strong>
              <span class="badge badge-neutral">${esc(genderLabel(v.gender))}</span>
            </div>
            <div class="help-text">${esc(v.description)}</div>
            <div class="btn-row">
              <button class="btn btn-secondary btn-sm" data-action="preview-voice" data-voice="${esc(v.id)}" ${!connected ? 'disabled' : ''}>Écouter</button>
              <button class="btn ${cfg.voice === v.id ? 'btn-primary' : 'btn-secondary'} btn-sm" data-action="select-voice" data-voice="${esc(v.id)}">
                ${cfg.voice === v.id ? 'Sélectionnée' : 'Sélectionner'}
              </button>
            </div>
          </div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderPersonality(state) {
  const connected = state.connectionState === 'connected';
  const cfg = state.draftConfig;
  const charCount = (cfg.systemPrompt || '').length;

  return `
    <div class="card">
      <h2>Identité et comportement de l'assistant</h2>
      <div class="grid-2">
        <div class="field">
          <label for="cfg-assistantName">Nom de l'assistant</label>
          <input type="text" id="cfg-assistantName" data-field="assistantName" maxlength="64" value="${esc(cfg.assistantName)}" />
        </div>
        <div class="field">
          <label for="cfg-role">Rôle</label>
          <input type="text" id="cfg-role" data-field="role" maxlength="128" value="${esc(cfg.role)}" />
        </div>
        <div class="field">
          <label for="cfg-responseLength">Longueur des réponses</label>
          <select id="cfg-responseLength" data-field="responseLength">
            <option value="short" ${cfg.responseLength === 'short' ? 'selected' : ''}>Courtes (1 à 3 phrases)</option>
            <option value="medium" ${cfg.responseLength === 'medium' ? 'selected' : ''}>Moyennes (court paragraphe)</option>
            <option value="detailed" ${cfg.responseLength === 'detailed' ? 'selected' : ''}>Détaillées et pédagogiques</option>
          </select>
        </div>
        <div class="field">
          <label for="cfg-tone-pers">Ton de la conversation</label>
          <select id="cfg-tone-pers" data-field="tone">
            <option value="warm" ${cfg.tone === 'warm' ? 'selected' : ''}>Chaleureux / Bienveillant</option>
            <option value="calm" ${cfg.tone === 'calm' ? 'selected' : ''}>Calme / Posé</option>
            <option value="neutral" ${cfg.tone === 'neutral' ? 'selected' : ''}>Neutre / Sobre</option>
            <option value="cheerful" ${cfg.tone === 'cheerful' ? 'selected' : ''}>Enjoué</option>
            <option value="serious" ${cfg.tone === 'serious' ? 'selected' : ''}>Sérieux / Formel</option>
          </select>
        </div>
      </div>

      <div class="field">
        <label for="cfg-systemPrompt">
          Instructions système
          <span style="float:right; font-weight:500; color:${charCount > MAX_SYSTEM_PROMPT_LENGTH ? 'var(--danger)' : 'var(--text-muted)'};">
            ${charCount} / ${MAX_SYSTEM_PROMPT_LENGTH} caractères
          </span>
        </label>
        <textarea id="cfg-systemPrompt" data-field="systemPrompt" maxlength="${MAX_SYSTEM_PROMPT_LENGTH}">${esc(cfg.systemPrompt)}</textarea>
      </div>

      <div class="btn-row">
        <button class="btn btn-primary" data-action="apply-config" ${!connected ? 'disabled' : ''}>Appliquer temporairement</button>
        <button class="btn btn-secondary" data-action="restore-prompt" ${!state.appliedConfig ? 'disabled' : ''}>Restaurer les instructions précédentes</button>
        <button class="btn btn-success" data-action="save-config" ${!connected ? 'disabled' : ''}>Enregistrer durablement</button>
      </div>
      <p class="help-text" style="margin-top:8px;">
        Information VoiceKit v0.6.7.2 : les nouvelles instructions conversationnelles enregistrées en NVS sont pleinement injectées dans <code>conversationInstruction</code> au démarrage du CoreS3.
      </p>
    </div>

    <div class="card">
      <h2>Instructions finales effectivement transmises au fournisseur</h2>
      <div class="prompt-preview">${esc(buildEffectivePromptPreview(cfg))}</div>
    </div>
  `;
}

function renderAudio(state) {
  const connected = state.connectionState === 'connected';
  const cfg = state.draftConfig;
  const st = state.deviceStatus;
  const rms = connected && st ? st.micLevelRms || 0 : 0;
  const rmsPct = Math.min(100, Math.round((rms / 8000) * 100));

  return `
    <div class="card">
      <h2>Haut-parleur du CoreS3 (AW88298)</h2>
      <div class="field">
        <label for="cfg-volume">Volume : <strong id="lbl-volume-val">${cfg.muted ? 'Muet' : `${cfg.volume} %`}</strong></label>
        <input type="range" id="cfg-volume" min="0" max="100" step="1" value="${cfg.volume}" data-slider="volume" />
        <p class="help-text">Plage recommandée sur CoreS3 : 60 à 85 % pour éviter la saturation. Les déplacements rapides du curseur sont regroupés automatiquement.</p>
      </div>
      <div class="btn-row">
        <button class="btn ${cfg.muted ? 'btn-danger' : 'btn-secondary'}" data-action="toggle-mute">
          ${cfg.muted ? 'Rétablir le son' : 'Muet'}
        </button>
        <button class="btn btn-secondary" data-action="test-tone" ${!connected ? 'disabled' : ''}>Test sonore (bip matériel)</button>
        <button class="btn btn-primary" data-action="test-voice" ${!connected ? 'disabled' : ''}>Test de synthèse vocale</button>
      </div>
    </div>

    <div class="card">
      <h2>Microphone et validation locale de parole (VoiceCaptureValidator)</h2>
      <div class="field">
        <label>Niveau sonore mesuré en temps réel : <strong>${connected && st ? `${rms} RMS` : '—'}</strong>
          ${connected && st?.micClipping ? '<span class="badge badge-danger">SATURATION</span>' : ''}
        </label>
        <div class="cs3-meter-wrap" style="height:10px;"><div class="cs3-meter-bar" style="width:${rmsPct}%"></div></div>
      </div>

      <div class="grid-2">
        <div class="field">
          <label for="mic-threshold">Seuil de détection du silence (RMS) : <strong>${cfg.mic.speechThresholdFloorRms} RMS</strong></label>
          <input type="number" id="mic-threshold" min="100" max="2500" step="20" value="${cfg.mic.speechThresholdFloorRms}" data-mic-field="speechThresholdFloorRms" />
        </div>
        <div class="field">
          <label for="mic-min-speech">Durée minimale de parole (ms)</label>
          <input type="number" id="mic-min-speech" min="100" max="2000" step="25" value="${cfg.mic.minSpeechDurationMs}" data-mic-field="minSpeechDurationMs" />
        </div>
        <div class="field">
          <label for="mic-max-record">Durée maximale d'enregistrement (ms)</label>
          <input type="number" id="mic-max-record" min="3000" max="30000" step="500" value="${cfg.mic.maxRecordDurationMs}" data-mic-field="maxRecordDurationMs" />
        </div>
        <div class="field">
          <label for="mic-silence">Durée de silence avant validation (ms)</label>
          <input type="number" id="mic-silence" min="400" max="4000" step="100" value="${cfg.mic.silenceValidationMs}" data-mic-field="silenceValidationMs" />
        </div>
      </div>

      <details class="advanced-section">
        <summary>Paramètres avancés de validation locale (VAD)</summary>
        <div class="grid-2" style="margin-top:10px;">
          <div class="field">
            <label for="mic-min-capture">Durée minimale de capture (ms)</label>
            <input type="number" id="mic-min-capture" min="150" max="2000" step="25" value="${cfg.mic.minCaptureDurationMs}" data-mic-field="minCaptureDurationMs" />
          </div>
          <div class="field">
            <label for="mic-min-consec">Segment continu minimal de parole (ms)</label>
            <input type="number" id="mic-min-consec" min="60" max="1000" step="10" value="${cfg.mic.minConsecutiveSpeechMs}" data-mic-field="minConsecutiveSpeechMs" />
          </div>
        </div>
      </details>

      <div class="btn-row" style="margin-top:14px;">
        <button class="btn btn-primary" data-action="apply-config" ${!connected ? 'disabled' : ''}>Appliquer les réglages audio</button>
        <button class="btn btn-secondary" data-action="reset-mic-defaults">Valeurs recommandées VoiceKit</button>
      </div>
    </div>
  `;
}

function renderInteraction(state) {
  const connected = state.connectionState === 'connected';
  const st = state.deviceStatus;

  return `
    <div class="card">
      <h2>Mode Push-to-Talk à deux clics (v0.1.0)</h2>
      <p class="help-text">
        Ce mode réutilise <code>VoiceInteractionController</code> et <code>VoiceCaptureValidator</code> de VoiceKit v0.6.7.2.
        Il est synchronisé en temps réel entre le navigateur et l'écran tactile du CoreS3.
      </p>
      <div class="kv-grid" style="margin:12px 0;">
        <div class="kv-item"><span class="kv-key">Mode actif</span><span class="kv-val">Push-to-Talk (2 clics)</span></div>
        <div class="kv-item"><span class="kv-key">État machine</span><span class="kv-val">${connected && st ? esc(st.interactionState) : '—'}</span></div>
        <div class="kv-item"><span class="kv-key">1er clic</span><span class="kv-val">Ouverture du microphone</span></div>
        <div class="kv-item"><span class="kv-key">2e clic</span><span class="kv-val">Validation locale + envoi IA</span></div>
        <div class="kv-item"><span class="kv-key">Silence</span><span class="kv-val">Rejet local sans envoi inutile</span></div>
        <div class="kv-item"><span class="kv-key">STOP</span><span class="kv-val">Prioritaire immédiat</span></div>
      </div>
      <div class="btn-row">
        <button class="btn btn-primary" data-action="start-capture" ${!connected || st?.micActive ? 'disabled' : ''}>1. Parler</button>
        <button class="btn btn-success" data-action="finish-capture" ${!connected || !st?.micActive ? 'disabled' : ''}>2. Terminer</button>
        <button class="btn btn-danger" data-action="stop" ${!connected ? 'disabled' : ''}>STOP immédiat</button>
      </div>
    </div>

    <div class="card">
      <h2>Modes ultérieurs (feuille de route)</h2>
      <p class="help-text">
        Les modes <strong>Conversation continue</strong> et <strong>Mot de réveil (Wake Word)</strong> sont documentés pour une version ultérieure afin de préserver la stabilité de la v0.1.0.
      </p>
    </div>
  `;
}

function renderProfiles(state) {
  const connected = state.connectionState === 'connected';
  const allProfiles = state.profilesManager.getAllProfiles();
  const activeName = state.draftConfig.profileName;

  return `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <h2>Bibliothèque de profils (sans secrets)</h2>
        <div class="btn-row">
          <button class="btn btn-secondary btn-sm" data-action="import-profile">Importer JSON</button>
          <button class="btn btn-secondary btn-sm" data-action="export-current-profile">Exporter la configuration active</button>
          <button class="btn btn-primary btn-sm" data-action="save-as-custom">Enregistrer comme profil local</button>
        </div>
      </div>

      <div class="grid-2" style="margin-top:12px;">
        ${allProfiles
          .map((item, idx) => {
            const p = item.config;
            const isSelected = p.profileName === activeName;
            return `
              <div class="profile-card ${isSelected ? 'selected' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <strong>${esc(p.profileName)}</strong>
                  <span class="badge ${item.builtIn ? 'badge-primary' : 'badge-neutral'}">${item.builtIn ? 'Préconfiguré' : 'Local'}</span>
                </div>
                <div class="help-text">${esc(p.role || p.assistantName)}</div>
                <div class="help-text">${esc(providerLabel(p.provider))} · ${esc(p.voice)} · ${esc(p.language)} · ${p.volume} %</div>
                <div class="btn-row">
                  <button class="btn btn-primary btn-sm" data-action="load-profile" data-profile-index="${idx}">Charger</button>
                  <button class="btn btn-secondary btn-sm" data-action="duplicate-profile" data-profile-index="${idx}">Dupliquer</button>
                  <button class="btn btn-secondary btn-sm" data-action="export-profile" data-profile-index="${idx}">Exporter</button>
                  ${
                    !item.builtIn
                      ? `<button class="btn btn-secondary btn-sm" data-action="rename-profile" data-profile-index="${idx}">Renommer</button>
                         <button class="btn btn-danger btn-sm" data-action="delete-profile" data-profile-index="${idx}">Suppr.</button>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="btn-row" style="margin-top:14px;">
        <button class="btn btn-success" data-action="save-config" ${!connected ? 'disabled' : ''}>Enregistrer le profil actif sur le CoreS3</button>
      </div>
    </div>
  `;
}

function renderDiagnostics(state) {
  const connected = state.connectionState === 'connected';
  const m = state.diagnosticsManager.getMetrics();
  const logs = state.diagnosticsManager.getLogs(state.logFilter);

  const cards = [
    ['Version VoiceKit-Studio', m ? `v${m.studioVersion}` : '—'],
    ['Version VoiceKit', m ? `v${m.voiceKitVersion}` : '—'],
    ['Temps de fonctionnement', m ? formatUptime(m.uptimeMs) : '—'],
    ['État USB', connected ? 'Connecté' : 'Déconnecté'],
    ['Wi-Fi / RSSI', m ? (m.wifiConnected ? `Connecté (${m.rssiDbm} dBm)` : 'Déconnecté') : '—'],
    ['Fournisseur / Modèle', m ? `${m.provider} · ${m.model}` : '—'],
    ['État session IA', m ? m.sessionState : '—'],
    ['RAM interne libre', m ? formatBytes(m.freeHeapBytes) : '—'],
    ['Min. RAM interne libre', m ? formatBytes(m.minFreeHeapBytes) : '—'],
    ['Plus grand bloc libre', m ? formatBytes(m.largestFreeBlockBytes) : '—'],
    ['Mémoire DMA libre', m ? formatBytes(m.freeDmaBytes) : '—'],
    ['PSRAM libre', m ? formatBytes(m.freePsramBytes) : '—'],
    ['Nombre de tâches FreeRTOS', m ? String(m.taskCount) : '—'],
    ['Durée moy. voice.update()', m ? `${m.avgVoiceUpdateUs} µs` : '—'],
    ['Reconnexions', m ? String(m.reconnectCount) : '—'],
    ['Erreurs cumulées', m ? String(m.errorCount) : '—'],
    ['Latence réponse mesurée', m && m.responseLatencyMs >= 0 ? `${m.responseLatencyMs} ms` : 'N/D'],
    ['Dernière erreur', m && m.lastError ? m.lastError : 'Aucune'],
  ];

  return `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
        <h2 style="margin:0;">Métriques temps réel du CoreS3</h2>
        <div class="btn-row">
          <button class="btn btn-primary btn-sm" data-action="refresh-diagnostics" ${!connected ? 'disabled' : ''}>Actualiser</button>
          <button class="btn btn-secondary btn-sm" data-action="copy-diagnostics">Copier le diagnostic</button>
          <button class="btn btn-secondary btn-sm" data-action="export-diagnostics">Exporter le rapport</button>
        </div>
      </div>
      <div class="metrics-grid">
        ${cards
          .map(
            ([label, val]) =>
              `<div class="metric-box"><div class="metric-label">${esc(label)}</div><div class="metric-value">${esc(val)}</div></div>`
          )
          .join('')}
      </div>
    </div>

    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <h2 style="margin:0;">Journal horodaté</h2>
        <div class="btn-row">
          ${[
            ['all', 'Tous'],
            ['info', 'Informations'],
            ['warn', 'Avertissements'],
            ['error', 'Erreurs'],
          ]
            .map(
              ([lvl, lbl]) =>
                `<button class="pill-btn ${state.logFilter === lvl ? 'active' : ''}" data-action="filter-logs" data-level="${lvl}">${lbl}</button>`
            )
            .join('')}
          <button class="btn btn-secondary btn-sm" data-action="clear-logs">Effacer le journal</button>
        </div>
      </div>
      <div class="log-box">
        ${
          logs.length === 0
            ? '<div class="log-line">Aucune entrée dans le journal.</div>'
            : logs
                .map(
                  (e) =>
                    `<div class="log-line ${esc(e.level)}">[${esc(e.time)}] [${esc(e.level.toUpperCase())}] [${esc(e.source)}] ${esc(e.message)}</div>`
                )
                .join('')
        }
      </div>
    </div>
  `;
}
