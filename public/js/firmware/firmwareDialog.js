/**
 * Fenêtre modale guidée « Installer ou mettre à jour VoiceKit » (6 étapes).
 * - Chargée à la demande (lazy) lors de l'ouverture du bouton ⚡ Firmware
 * - Construction stricte via API DOM (aucune injection HTML)
 * - Partage exclusif du port USB via serialPortCoordinator
 * - Progression réelle en octets écrits, zéro progression simulée
 * - Distinction explicite entre écriture réussie et reconnexion au protocole VoiceKit
 */

import { formatBytesSize, formatHexOffset, getTotalPackageSize } from './firmwareManifest.js';
import { checkChipCompatibility } from './firmwareValidator.js';
import { CORES3_DOWNLOAD_MODE_STEPS, createFirmwareFlasher, mapFlashError } from './firmwareFlasher.js';
import { createFirmwareManager } from './firmwareManager.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

const PHASE_STEPS = [
  { id: 'bootloader', label: 'Connexion au chargeur de démarrage' },
  { id: 'identify', label: 'Identification du processeur' },
  { id: 'prepare', label: 'Préparation' },
  { id: 'write', label: 'Écriture' },
  { id: 'verify', label: 'Vérification' },
  { id: 'reboot', label: 'Redémarrage' },
];

export function createFirmwareDialogController({
  dialogEl,
  coordinator,
  serialClient,
  getAppState,
  onStopVoice,
  onCancelSync,
  onExportBackup,
  onReconnectAfterFlash,
}) {
  const manager = createFirmwareManager();
  const flasher = createFirmwareFlasher();

  let step = 'select_package'; // 'select_package' | 'connect_port' | 'verify' | 'confirm' | 'flashing' | 'done'
  let detectedChip = '';
  let selectedPort = null;
  let boardConfirmed = false;
  let flashMode = 'update'; // 'update' | 'full'
  let currentPhase = '';
  let progressPercent = 0;
  let writtenBytes = 0;
  let totalBytes = 0;
  let errorInfo = null;
  let reconnectStatus = 'idle'; // 'idle' | 'waiting' | 'connected' | 'port_changed' | 'failed'
  let reconnectedDeviceInfo = null;
  const flashLogs = [];

  // Input caché pour sélectionner un dossier local de paquet de firmware
  const dirInput = document.createElement('input');
  dirInput.type = 'file';
  dirInput.multiple = true;
  dirInput.setAttribute('webkitdirectory', '');
  dirInput.hidden = true;
  document.body.appendChild(dirInput);

  const filesInput = document.createElement('input');
  filesInput.type = 'file';
  filesInput.multiple = true;
  filesInput.accept = '.json,.bin';
  filesInput.hidden = true;
  document.body.appendChild(filesInput);

  function addLog(line) {
    const time = new Date().toTimeString().slice(0, 8);
    flashLogs.push(`${time} ${line}`);
    if (flashLogs.length > 200) flashLogs.shift();
  }

  function isCriticalWriteActive() {
    return step === 'flashing';
  }

  if (dialogEl) {
    dialogEl.addEventListener('cancel', (e) => {
      if (isCriticalWriteActive()) {
        e.preventDefault();
      } else {
        close();
      }
    });
  }

  async function handleFilesPicked(fileList) {
    errorInfo = null;
    try {
      const pkg = await manager.loadLocalFiles(fileList);
      addLog(`Paquet local chargé : ${pkg.manifest?.firmwareVersion || '?'} (${pkg.manifest?.packageType || '?'})`);
      if (!pkg.validation.valid) {
        errorInfo = {
          code: 'INVALID_PACKAGE',
          message: pkg.validation.errors.join(' '),
        };
      } else {
        const appState = getAppState();
        const hasCompatibleInstalled =
          appState?.connectionState === 'connected' && appState?.deviceInfo?.firmware === 'VoiceKit-Studio';
        flashMode = pkg.manifest.packageType === 'full' && !hasCompatibleInstalled ? 'full' : 'update';
        step = 'connect_port';
      }
    } catch (err) {
      errorInfo = { code: 'PACKAGE_LOAD_ERROR', message: err.message };
    }
    render();
  }

  dirInput.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files && files.length > 0) handleFilesPicked(files);
    dirInput.value = '';
  });

  filesInput.addEventListener('change', (e) => {
    const files = e.target.files;
    if (files && files.length > 0) handleFilesPicked(files);
    filesInput.value = '';
  });

  async function open() {
    if (!dialogEl) return;
    errorInfo = null;
    step = 'select_package';
    detectedChip = '';
    selectedPort = null;
    boardConfirmed = false;
    currentPhase = '';
    progressPercent = 0;
    writtenBytes = 0;
    totalBytes = 0;
    reconnectStatus = 'idle';
    reconnectedDeviceInfo = null;

    await manager.checkOfficialPackage();
    render();
    if (!dialogEl.open) dialogEl.showModal();
  }

  async function close() {
    if (isCriticalWriteActive()) return;
    await flasher.disconnect();
    coordinator.releaseFromFlasher();
    if (dialogEl?.open) dialogEl.close();
  }

  async function handleSelectPortAndVerify() {
    errorInfo = null;
    const pkg = manager.getLoadedPackage();
    if (!pkg || !pkg.validation.valid) {
      errorInfo = { code: 'INVALID_PACKAGE', message: 'Sélectionne d’abord un paquet de firmware valide.' };
      render();
      return;
    }

    if (!flasher.isWebSerialAvailable()) {
      errorInfo = {
        code: 'WEB_SERIAL_UNAVAILABLE',
        message: 'Web Serial API indisponible. Ouvre VoiceKit Studio dans Google Chrome ou Microsoft Edge sur Windows 11.',
      };
      render();
      return;
    }

    try {
      // Libérer proprement le port VoiceKit Studio si connecté
      await coordinator.acquireForFlasher({
        serialClient,
        onStopVoice,
        onCancelSync,
      });

      addLog('Sélection du port USB du CoreS3…');
      selectedPort = await flasher.selectPort();

      step = 'verify';
      currentPhase = 'bootloader';
      render();

      const probe = await flasher.connectAndIdentify({
        port: selectedPort,
        onPhase: (phaseId, label) => {
          currentPhase = phaseId;
          addLog(label);
          render();
        },
        onLog: (line) => addLog(line),
      });

      detectedChip = probe.chipName;
      const compat = checkChipCompatibility(detectedChip, pkg.manifest);
      if (!compat.compatible) {
        await flasher.disconnect();
        coordinator.releaseFromFlasher();
        errorInfo = { code: 'WRONG_CHIP', message: compat.reason };
        step = 'connect_port';
        render();
        return;
      }

      step = 'confirm';
      render();
    } catch (err) {
      await flasher.disconnect();
      coordinator.releaseFromFlasher();
      errorInfo = mapFlashError(err);
      addLog(`Erreur : ${errorInfo.message}`);
      step = 'connect_port';
      render();
    }
  }

  async function handleStartFlash() {
    const pkg = manager.getLoadedPackage();
    if (!pkg || !pkg.validation.valid || !boardConfirmed) return;

    errorInfo = null;
    step = 'flashing';
    currentPhase = 'prepare';
    progressPercent = 0;
    writtenBytes = 0;
    totalBytes = getTotalPackageSize(pkg.manifest);
    render();

    try {
      const result = await flasher.flashPackage({
        manifest: pkg.manifest,
        fileMap: pkg.fileMap,
        mode: flashMode,
        onPhase: (phaseId, label) => {
          currentPhase = phaseId;
          addLog(label);
          render();
        },
        onProgress: (p) => {
          progressPercent = p.percent ?? progressPercent;
          writtenBytes = p.writtenBytes ?? writtenBytes;
          totalBytes = p.totalBytes ?? totalBytes;
          renderProgressOnly();
        },
        onLog: (line) => addLog(line),
      });

      coordinator.releaseFromFlasher();
      step = 'done';
      reconnectStatus = 'waiting';
      addLog(`Écriture et vérification réussies (${result.writtenBytes} octets). Attente du redémarrage…`);
      render();

      // Attendre le redémarrage du CoreS3 puis tenter la reconnexion au protocole normal
      await new Promise((r) => setTimeout(r, 2500));
      try {
        const info = await onReconnectAfterFlash(result.port);
        reconnectedDeviceInfo = info;
        reconnectStatus = 'connected';
        addLog(`Reconnexion réussie : ${info.firmware} v${info.version} (VoiceKit v${info.voiceKitVersion}).`);
      } catch (reconnErr) {
        reconnectStatus = 'port_changed';
        addLog(`Reconnexion automatique impossible (${reconnErr.message}). Sélectionne le port USB si Windows l’a réassigné.`);
      }
      render();
    } catch (err) {
      await flasher.disconnect();
      coordinator.releaseFromFlasher();
      errorInfo = mapFlashError(err);
      addLog(`Échec flashage : ${errorInfo.message}`);
      step = 'connect_port';
      render();
    }
  }

  function renderProgressOnly() {
    const bar = dialogEl?.querySelector('.vk-fw-progress-fill');
    const pctEl = dialogEl?.querySelector('.vk-fw-progress-pct');
    const bytesEl = dialogEl?.querySelector('.vk-fw-progress-bytes');
    if (bar) bar.style.width = `${progressPercent}%`;
    if (pctEl) pctEl.textContent = `${progressPercent} %`;
    if (bytesEl && totalBytes > 0) {
      bytesEl.textContent = `${formatBytesSize(writtenBytes)} / ${formatBytesSize(totalBytes)}`;
    }
  }

  function renderAdvancedSection(pkg) {
    const details = el('details', 'vk-fw-advanced');
    details.append(el('summary', '', 'Options avancées et journal'));

    if (pkg?.manifest) {
      const m = pkg.manifest;
      const tech = el('div', 'vk-fw-kv');
      const items = [
        ['Carte cible', m.targetBoard || '—'],
        ['Processeur cible', m.targetChip || '—'],
        ['Flash', `${m.flashSize || '—'} · ${m.flashMode || '—'} · ${m.flashFreq || '—'}`],
        ['Partitions', m.partitionScheme || '—'],
        ['Catégorie', m.category === 'personal' ? 'Personnel (local)' : 'Distribution'],
        ['Type paquet', m.packageType === 'full' ? 'Installation complète' : 'Mise à jour'],
      ];
      items.forEach(([k, v]) => {
        const item = el('div', 'vk-fw-kv-item');
        item.append(el('span', 'vk-fw-kv-k', k), el('strong', 'vk-fw-kv-v', v));
        tech.append(item);
      });
      details.append(tech);

      if (Array.isArray(m.files) && m.files.length > 0) {
        const fileList = el('ul', 'vk-fw-file-list');
        m.files.forEach((f) => {
          fileList.append(
            el(
              'li',
              '',
              `${f.role} (${f.path}) @ ${formatHexOffset(f.offset)} — ${formatBytesSize(f.size)} — SHA-256 ${String(f.sha256 || '').slice(0, 12)}…`
            )
          );
        });
        details.append(fileList);
      }
    }

    const helpBox = el('div', 'vk-fw-help-box');
    helpBox.append(el('strong', '', 'Mode téléchargement manuel M5Stack CoreS3 :'));
    const ol = el('ol', 'vk-fw-steps-list');
    CORES3_DOWNLOAD_MODE_STEPS.forEach((s) => ol.append(el('li', '', s)));
    helpBox.append(ol);
    details.append(helpBox);

    const logBox = el('pre', 'vk-fw-log', flashLogs.length ? flashLogs.join('\n') : 'Aucune trace pour le moment.');
    details.append(logBox);
    return details;
  }

  function render() {
    if (!dialogEl) return;
    dialogEl.replaceChildren();

    const appState = getAppState();
    const pkg = manager.getLoadedPackage();
    const official = manager.getOfficialManifest();

    const header = el('div', 'vk-fw-head');
    header.append(el('h2', 'vk-fw-title', 'Installer ou mettre à jour VoiceKit'));
    if (!isCriticalWriteActive()) {
      const closeBtn = el('button', 'vk-fw-close', '✕');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Fermer');
      closeBtn.addEventListener('click', () => close());
      header.append(closeBtn);
    }
    dialogEl.append(header);

    // Synthèse appareil & paquet
    const infoGrid = el('div', 'vk-fw-kv');
    const installedVer =
      appState?.connectionState === 'connected' && appState?.deviceInfo?.version
        ? `v${appState.deviceInfo.version}`
        : 'Non détectée';
    const availableVer = pkg?.manifest?.firmwareVersion
      ? `v${pkg.manifest.firmwareVersion}`
      : official?.firmwareVersion
      ? `v${official.firmwareVersion}`
      : 'Aucun paquet sélectionné';
    const vkVer = pkg?.manifest?.voiceKitVersion
      ? `v${pkg.manifest.voiceKitVersion}`
      : official?.voiceKitVersion
      ? `v${official.voiceKitVersion}`
      : '—';
    const sizeText = pkg?.manifest ? formatBytesSize(getTotalPackageSize(pkg.manifest)) : '—';
    const compatText = pkg
      ? pkg.validation.valid
        ? 'Compatible CoreS3 (SHA-256 vérifié)'
        : 'Paquet invalide'
      : 'En attente de paquet';

    [
      ['Appareil', 'M5Stack CoreS3'],
      ['Processeur détecté', detectedChip || 'Non vérifié'],
      ['Version installée', installedVer],
      ['Firmware disponible', availableVer],
      ['Version VoiceKit', vkVer],
      ['Taille du firmware', sizeText],
      ['Compatibilité', compatText],
    ].forEach(([k, v]) => {
      const item = el('div', 'vk-fw-kv-item');
      item.append(el('span', 'vk-fw-kv-k', k), el('strong', 'vk-fw-kv-v', v));
      infoGrid.append(item);
    });
    dialogEl.append(infoGrid);

    if (errorInfo) {
      const errBox = el('div', 'vk-fw-alert is-error');
      errBox.append(el('p', '', errorInfo.message));
      if (errorInfo.needsDownloadModeHelp) {
        const ol = el('ol', 'vk-fw-steps-list');
        CORES3_DOWNLOAD_MODE_STEPS.forEach((s) => ol.append(el('li', '', s)));
        errBox.append(ol);
      }
      dialogEl.append(errBox);
    }

    if (pkg?.validation?.warnings?.length) {
      pkg.validation.warnings.forEach((w) => {
        const warnBox = el('div', 'vk-fw-alert is-warn');
        warnBox.append(el('p', '', w));
        dialogEl.append(warnBox);
      });
    }

    // Contenu de l'étape courante
    const body = el('div', 'vk-fw-body');

    if (step === 'select_package') {
      body.append(
        el(
          'p',
          'vk-fw-step-text',
          'Étape 1 — Branche ton CoreS3 avec un câble USB de données, puis sélectionne un paquet de firmware compatible.'
        )
      );

      if (!official && !pkg) {
        body.append(
          el(
            'p',
            'vk-fw-note',
            'Aucun firmware officiel générique n’est inclus dans ce dépôt. Pour préparer ton paquet local avec tes identifiants, exécute « npm run firmware:build » puis clique sur « Choisir un paquet local » et sélectionne le dossier généré dans firmware-packages/local/.'
          )
        );
      }

      const actionsRow = el('div', 'vk-fw-actions');
      const installBtn = el('button', 'vk-btn-primary', 'Installer le firmware');
      installBtn.type = 'button';
      installBtn.disabled = !official && !(pkg && pkg.validation.valid);
      installBtn.addEventListener('click', async () => {
        if (pkg && pkg.validation.valid) {
          step = 'connect_port';
          render();
        } else if (official) {
          try {
            await manager.loadOfficialPackage();
            step = 'connect_port';
          } catch (err) {
            errorInfo = { code: 'OFFICIAL_LOAD_ERROR', message: err.message };
          }
          render();
        }
      });

      const localDirBtn = el('button', 'vk-btn-ghost vk-fw-btn-dark', 'Choisir un paquet local');
      localDirBtn.type = 'button';
      localDirBtn.addEventListener('click', () => dirInput.click());

      const localFilesBtn = el('button', 'vk-btn-ghost vk-fw-btn-dark', 'Sélectionner des fichiers…');
      localFilesBtn.type = 'button';
      localFilesBtn.title = 'Sélectionne manifest.json et les fichiers .bin ensemble.';
      localFilesBtn.addEventListener('click', () => filesInput.click());

      actionsRow.append(installBtn, localDirBtn, localFilesBtn);
      body.append(actionsRow);
    } else if (step === 'connect_port') {
      body.append(el('p', 'vk-fw-step-text', 'Étape 2 — Sélectionne le port USB de ton CoreS3.'));
      body.append(
        el(
          'p',
          'vk-fw-note',
          'VoiceKit Studio libère automatiquement la connexion série active avant de communiquer avec le chargeur de démarrage de l’ESP32-S3.'
        )
      );

      if (appState?.connectionState === 'connected') {
        const backupRow = el('div', 'vk-fw-backup-row');
        backupRow.append(
          el(
            'span',
            '',
            'Conseil : sauvegarde tes paramètres exportables avant l’installation (hors secrets).'
          )
        );
        const backupBtn = el('button', 'vk-btn-ghost vk-fw-btn-dark vk-btn-sm', 'Exporter mes paramètres');
        backupBtn.type = 'button';
        backupBtn.addEventListener('click', () => onExportBackup());
        backupRow.append(backupBtn);
        body.append(backupRow);
      }

      const actionsRow = el('div', 'vk-fw-actions');
      const selectPortBtn = el('button', 'vk-btn-primary', 'Sélectionner le CoreS3');
      selectPortBtn.type = 'button';
      selectPortBtn.addEventListener('click', () => handleSelectPortAndVerify());

      const backBtn = el('button', 'vk-btn-ghost vk-fw-btn-dark', 'Changer de paquet');
      backBtn.type = 'button';
      backBtn.addEventListener('click', () => {
        step = 'select_package';
        errorInfo = null;
        render();
      });

      actionsRow.append(selectPortBtn, backBtn);
      body.append(actionsRow);
    } else if (step === 'verify') {
      body.append(el('p', 'vk-fw-step-text', 'Étape 3 — Vérification du processeur et du chargeur de démarrage…'));
      body.append(el('p', 'vk-fw-note', 'Connexion à l’ESP32-S3 en cours. Ne débranche pas le câble USB.'));
    } else if (step === 'confirm') {
      body.append(el('p', 'vk-fw-step-text', 'Étape 4 — Confirme le modèle et le type d’installation.'));

      // Choix Mise à jour vs Installation complète
      const modeBox = el('div', 'vk-fw-mode-box');
      const canFull = pkg?.manifest?.packageType === 'full';

      const updLabel = el('label', 'vk-fw-radio');
      const updRadio = document.createElement('input');
      updRadio.type = 'radio';
      updRadio.name = 'fw-mode';
      updRadio.value = 'update';
      updRadio.checked = flashMode === 'update';
      updRadio.addEventListener('change', () => {
        flashMode = 'update';
        render();
      });
      updLabel.append(
        updRadio,
        el('span', '', 'Mise à jour (recommandé si VoiceKit est déjà installé — préserve tes réglages NVS)')
      );
      modeBox.append(updLabel);

      const fullLabel = el('label', 'vk-fw-radio');
      const fullRadio = document.createElement('input');
      fullRadio.type = 'radio';
      fullRadio.name = 'fw-mode';
      fullRadio.value = 'full';
      fullRadio.disabled = !canFull;
      fullRadio.checked = flashMode === 'full';
      fullRadio.addEventListener('change', () => {
        flashMode = 'full';
        render();
      });
      fullLabel.append(
        fullRadio,
        el(
          'span',
          '',
          canFull
            ? 'Installation complète (carte vierge — écrit bootloader, partitions, OTA et firmware ; conservation NVS non garantie)'
            : 'Installation complète (indisponible : ce paquet est une mise à jour uniquement)'
        )
      );
      modeBox.append(fullLabel);
      body.append(modeBox);

      // Confirmation explicite du modèle CoreS3 (car le chip ID identifie seulement ESP32-S3)
      const confirmBoardLabel = el('label', 'vk-fw-checkbox');
      const boardCb = document.createElement('input');
      boardCb.type = 'checkbox';
      boardCb.checked = boardConfirmed;
      boardCb.addEventListener('change', () => {
        boardConfirmed = boardCb.checked;
        render();
      });
      confirmBoardLabel.append(
        boardCb,
        el(
          'span',
          '',
          `Processeur ${detectedChip} détecté. Je confirme que l’appareil branché est bien un M5Stack CoreS3.`
        )
      );
      body.append(confirmBoardLabel);

      const warn = el('div', 'vk-fw-alert is-warn');
      warn.append(el('p', '', 'Le firmware actuellement installé sera remplacé.'));
      body.append(warn);

      const actionsRow = el('div', 'vk-fw-actions');
      const goBtn = el('button', 'vk-btn-primary', 'Installer maintenant');
      goBtn.type = 'button';
      goBtn.disabled = !boardConfirmed;
      goBtn.addEventListener('click', () => handleStartFlash());

      const cancelBtn = el('button', 'vk-btn-ghost vk-fw-btn-dark', 'Annuler');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', () => close());

      actionsRow.append(goBtn, cancelBtn);
      body.append(actionsRow);
    } else if (step === 'flashing') {
      body.append(el('p', 'vk-fw-step-text', 'Étape 5 — Installation en cours…'));
      const warn = el('div', 'vk-fw-alert is-warn');
      warn.append(el('p', '', 'Ne débranche pas le câble USB et ne ferme pas cet onglet pendant l’écriture.'));
      body.append(warn);

      const progHead = el('div', 'vk-fw-progress-head');
      progHead.append(
        el('strong', 'vk-fw-progress-pct', `${progressPercent} %`),
        el('span', 'vk-fw-progress-bytes', totalBytes > 0 ? `${formatBytesSize(writtenBytes)} / ${formatBytesSize(totalBytes)}` : '')
      );
      const progTrack = el('div', 'vk-fw-progress-track');
      const progFill = el('div', 'vk-fw-progress-fill');
      progFill.style.width = `${progressPercent}%`;
      progTrack.append(progFill);
      body.append(progHead, progTrack);

      const phaseList = el('ul', 'vk-fw-phases');
      const curIdx = PHASE_STEPS.findIndex((p) => p.id === currentPhase);
      PHASE_STEPS.forEach((p, idx) => {
        const statusCls = idx < curIdx ? 'is-done' : idx === curIdx ? 'is-active' : '';
        const li = el('li', statusCls, `${idx < curIdx ? '✓ ' : idx === curIdx ? '▸ ' : '○ '}${p.label}`);
        phaseList.append(li);
      });
      body.append(phaseList);
    } else if (step === 'done') {
      body.append(el('p', 'vk-fw-step-text', 'Étape 6 — Installation terminée. Ton CoreS3 va redémarrer.'));

      const writeOk = el('div', 'vk-fw-alert is-success');
      writeOk.append(el('p', '', 'Écriture et vérification du firmware réussies.'));
      body.append(writeOk);

      if (reconnectStatus === 'waiting') {
        body.append(el('p', 'vk-fw-note', 'Reconnexion automatique au protocole VoiceKit Studio en cours…'));
      } else if (reconnectStatus === 'connected' && reconnectedDeviceInfo) {
        const recOk = el('div', 'vk-fw-alert is-success');
        recOk.append(
          el(
            'p',
            '',
            `Reconnexion au firmware réussie : ${reconnectedDeviceInfo.firmware} v${reconnectedDeviceInfo.version} (VoiceKit v${reconnectedDeviceInfo.voiceKitVersion}).`
          )
        );
        body.append(recOk);
      } else if (reconnectStatus === 'port_changed' || reconnectStatus === 'failed') {
        const recWarn = el('div', 'vk-fw-alert is-warn');
        recWarn.append(
          el(
            'p',
            '',
            'L’écriture a réussi, mais le port USB a peut-être changé après le redémarrage. Sélectionne le port du CoreS3 pour te reconnecter.'
          )
        );
        body.append(recWarn);
      }

      const actionsRow = el('div', 'vk-fw-actions');
      if (reconnectStatus !== 'connected') {
        const recBtn = el('button', 'vk-btn-primary', 'Reconnecter le CoreS3');
        recBtn.type = 'button';
        recBtn.addEventListener('click', async () => {
          reconnectStatus = 'waiting';
          render();
          try {
            const info = await onReconnectAfterFlash(null);
            reconnectedDeviceInfo = info;
            reconnectStatus = 'connected';
          } catch (err) {
            reconnectStatus = 'failed';
            errorInfo = { code: 'RECONNECT_FAILED', message: err.message };
          }
          render();
        });
        actionsRow.append(recBtn);
      }

      const doneBtn = el('button', 'vk-btn-ghost vk-fw-btn-dark', 'Fermer');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => close());
      actionsRow.append(doneBtn);
      body.append(actionsRow);
    }

    dialogEl.append(body);
    dialogEl.append(renderAdvancedSection(pkg));
  }

  return {
    open,
    close,
  };
}
