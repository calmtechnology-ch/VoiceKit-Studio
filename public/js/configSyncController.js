/**
 * Contrôleur centralisé de synchronisation automatique (RAM uniquement, sans NVS).
 *
 * Responsabilités :
 * - Validation locale préalable (validateConfig)
 * - Regroupement (coalescing) des modifications successives avec debounce configurable
 * - Une seule opération apply_config en vol à la fois
 * - Détection des modifications identiques (aucun envoi inutile)
 * - Gestion des modifications survenant pendant une synchronisation (pendingFollowUp)
 * - Protection contre les réponses obsolètes (generation)
 * - Différé automatique des changements incompatibles pendant une interaction vocale
 * - Distinction explicite des états de commande (sent / accepted / applying / applied /
 *   rejected / response_lost / disconnected)
 * - Récupération contrôlée après timeout (get_status + get_config, comparaison, pas de boucle infinie)
 * - Conservation intégrale du brouillon local (draftConfig) en cas d'erreur
 */

import {
  cloneConfig,
  computeConfigPatch,
  configsEqual,
  doesPatchRequireReconnect,
  stripSecretsAndUnknownFields,
  validateConfig,
} from './configuration.js';

export function createConfigSyncController({
  serial,
  getState,
  onSyncStateChange = () => {},
  onAppliedConfig = () => {},
  onDeviceStatus = () => {},
  onPromptRequiresReboot = () => {},
  onNotice = () => {},
  onLog = () => {},
  defaultDebounceMs = 220,
} = {}) {
  let phase = 'idle'; // 'idle' | 'debouncing' | 'sending' | 'reconnecting' | 'recovering' | 'deferred' | 'error'
  let lastCommandStage = 'idle'; // 'idle' | 'sent' | 'accepted' | 'applying' | 'applied' | 'rejected' | 'response_lost' | 'disconnected'
  let lastError = '';
  let canRetry = false;

  let debounceTimer = null;
  let inFlight = false;
  let pendingFollowUp = false;
  let deferredPending = false;
  let generation = 0;

  function setSyncState(nextPhase, extra = {}) {
    phase = nextPhase;
    if (extra.stage !== undefined) lastCommandStage = extra.stage;
    if (extra.error !== undefined) lastError = extra.error;
    if (extra.canRetry !== undefined) canRetry = Boolean(extra.canRetry);
    onSyncStateChange(getSyncState());
  }

  function getSyncState() {
    return {
      phase,
      stage: lastCommandStage,
      error: lastError,
      canRetry,
      inFlight,
      deferredPending,
    };
  }

  function isVoiceInteractionBusy(state) {
    if (!state) return false;
    if (state.voicePreviewPhase && state.voicePreviewPhase !== 'idle') return true;
    const ds = state.deviceStatus;
    if (!ds) return false;
    return ds.state === 'LISTENING' || ds.state === 'PROCESSING' || ds.state === 'SPEAKING' || Boolean(ds.audioPlaying);
  }

  function cancelPending() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    pendingFollowUp = false;
    deferredPending = false;
    generation += 1;
    if (!inFlight) {
      setSyncState('idle', { stage: 'idle', error: '', canRetry: false });
    }
  }

  function resetOnDisconnect() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    inFlight = false;
    pendingFollowUp = false;
    deferredPending = false;
    generation += 1;
    setSyncState('idle', { stage: 'disconnected', error: '', canRetry: false });
  }

  /**
   * Planifie l'application automatique du draftConfig actuel sur le CoreS3 (RAM uniquement).
   */
  function scheduleApply({ debounceMs = defaultDebounceMs, immediate = false } = {}) {
    const state = getState();
    if (!state || state.connectionState !== 'connected') {
      return { scheduled: false, reason: 'DISCONNECTED' };
    }
    if (state.conflictSuspended) {
      return { scheduled: false, reason: 'CONFLICT_SUSPENDED' };
    }

    const check = validateConfig(state.draftConfig, state.voiceCatalog);
    if (!check.valid) {
      const errMsg = check.errors.join(' ');
      setSyncState('error', { stage: 'rejected', error: errMsg, canRetry: false });
      onNotice('error', errMsg, 0);
      return { scheduled: false, reason: 'INVALID_CONFIG', errors: check.errors };
    }

    // Détection de modification identique
    if (state.appliedConfig && configsEqual(state.draftConfig, state.appliedConfig)) {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      pendingFollowUp = false;
      deferredPending = false;
      if (phase === 'error' || phase === 'debouncing' || phase === 'deferred') {
        setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
      }
      return { scheduled: false, reason: 'UNCHANGED' };
    }

    // Si une interaction vocale est active, différer les modifications incompatibles
    const patch = computeConfigPatch(state.draftConfig, state.appliedConfig);
    const requiresReconnect = doesPatchRequireReconnect(patch, state.appliedConfig);
    if (isVoiceInteractionBusy(state) && requiresReconnect) {
      deferredPending = true;
      setSyncState('deferred', { stage: 'idle', error: '', canRetry: false });
      onNotice('info', 'Modification mise en attente jusqu’à la fin de la conversation en cours.', 4000);
      return { scheduled: true, deferred: true };
    }

    if (inFlight) {
      pendingFollowUp = true;
      return { scheduled: true, queued: true };
    }

    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    if (immediate || debounceMs <= 0) {
      flushNow();
      return { scheduled: true, immediate: true };
    }

    setSyncState('debouncing', { stage: 'idle', error: '', canRetry: false });
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      flushNow();
    }, debounceMs);
    return { scheduled: true };
  }

  /**
   * Récupération contrôlée après un timeout apply_config :
   * 1. Conserve le brouillon local (jamais écrasé)
   * 2. Vérifie la connexion USB
   * 3. Interroge get_status et get_config (une passe bornée)
   * 4. Compare active vs draftConfig : rétablit l'état si conforme, sinon propose Réessayer
   */
  async function recoverAfterTimeout(expectedDraft, reqGen) {
    const state = getState();
    if (!state || state.connectionState !== 'connected' || !serial.isConnected?.()) {
      setSyncState('idle', { stage: 'disconnected', error: '', canRetry: false });
      return { recovered: false, reason: 'DISCONNECTED' };
    }

    setSyncState('recovering', { stage: 'response_lost', error: '', canRetry: false });
    onLog('warn', 'Sync', 'Réponse apply_config expirée : vérification de l’état réel du CoreS3…');

    try {
      const [statusResp, cfgResp] = await Promise.all([
        serial.getStatus().catch(() => null),
        serial.getConfig().catch(() => null),
      ]);

      if (reqGen !== generation) {
        return { recovered: false, reason: 'STALE' };
      }

      if (statusResp?.ok && statusResp.data) {
        onDeviceStatus(statusResp.data);
      }

      if (cfgResp?.ok && cfgResp.data?.active) {
        const remoteActive = stripSecretsAndUnknownFields(cfgResp.data.active);
        onAppliedConfig(remoteActive);

        if (configsEqual(remoteActive, expectedDraft)) {
          onLog('info', 'Sync', 'Configuration confirmée active sur le CoreS3 après vérification.');
          setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
          onNotice('success', 'Modifications actives sur le CoreS3.', 3500);
          return { recovered: true };
        }
      }

      const msg = 'La réponse du CoreS3 a expiré et les réglages actifs diffèrent encore. Clique sur Réessayer.';
      setSyncState('error', { stage: 'response_lost', error: msg, canRetry: true });
      onNotice('error', msg, 0);
      return { recovered: false, reason: 'MISMATCH' };
    } catch {
      const msg = 'Impossible de vérifier la synchronisation avec le CoreS3. Clique sur Réessayer.';
      setSyncState('error', { stage: 'response_lost', error: msg, canRetry: true });
      onNotice('error', msg, 0);
      return { recovered: false, reason: 'RECOVERY_FAILED' };
    }
  }

  async function flushNow() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    const state = getState();
    if (!state || state.connectionState !== 'connected') {
      setSyncState('idle', { stage: 'disconnected', error: '', canRetry: false });
      return { ok: false, reason: 'DISCONNECTED' };
    }
    if (state.conflictSuspended) {
      return { ok: false, reason: 'CONFLICT_SUSPENDED' };
    }

    if (inFlight) {
      pendingFollowUp = true;
      return { ok: false, reason: 'IN_FLIGHT' };
    }

    const desiredDraft = cloneConfig(state.draftConfig);
    const check = validateConfig(desiredDraft, state.voiceCatalog);
    if (!check.valid) {
      const errMsg = check.errors.join(' ');
      setSyncState('error', { stage: 'rejected', error: errMsg, canRetry: false });
      onNotice('error', errMsg, 0);
      return { ok: false, reason: 'INVALID_CONFIG' };
    }

    if (state.appliedConfig && configsEqual(desiredDraft, state.appliedConfig)) {
      setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
      return { ok: true, skipped: true };
    }

    const patch = computeConfigPatch(desiredDraft, state.appliedConfig);
    if (Object.keys(patch).length === 0) {
      setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
      return { ok: true, skipped: true };
    }

    const expectsReconnect = doesPatchRequireReconnect(patch, state.appliedConfig);
    if (isVoiceInteractionBusy(state) && expectsReconnect) {
      deferredPending = true;
      setSyncState('deferred', { stage: 'idle', error: '', canRetry: false });
      return { ok: false, reason: 'DEFERRED' };
    }

    inFlight = true;
    pendingFollowUp = false;
    deferredPending = false;
    const reqGen = ++generation;

    setSyncState(expectsReconnect ? 'reconnecting' : 'sending', {
      stage: 'sent',
      error: '',
      canRetry: false,
    });

    try {
      const resp = await serial.applyConfig(patch, { expectsReconnect });

      if (reqGen !== generation) {
        return { ok: false, reason: 'STALE' };
      }

      if (!resp || !resp.ok) {
        const errMsg = resp?.message || resp?.error || "Échec d'application sur le CoreS3.";
        const retryable = resp?.error === 'BUSY' || resp?.error === 'RECONNECT_TIMEOUT';
        setSyncState('error', { stage: 'rejected', error: errMsg, canRetry: retryable });
        onNotice('error', errMsg, 0);
        return { ok: false, reason: resp?.error || 'REJECTED' };
      }

      if (resp.data?.active) {
        onAppliedConfig(stripSecretsAndUnknownFields(resp.data.active));
      }
      if (resp.data?.promptRequiresReboot) {
        onPromptRequiresReboot(true);
      }

      if (resp.data?.async) {
        setSyncState('reconnecting', { stage: 'applying', error: '', canRetry: false });
        if (resp.data?.promptRequiresReboot) {
          onNotice(
            'warning',
            'Modifications transmises. Enregistre puis redémarre le CoreS3 pour activer les nouvelles instructions.',
            8000
          );
        } else {
          onNotice('info', 'Reconnexion de l’assistant en cours…', 4500);
        }
      } else {
        setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
        if (resp.data?.promptRequiresReboot) {
          onNotice(
            'warning',
            'Enregistre puis redémarre le CoreS3 pour activer les nouvelles instructions.',
            8000
          );
        } else {
          onNotice('success', 'Modifications actives sur le CoreS3.', 3000);
        }
      }

      return { ok: true, async: Boolean(resp.data?.async) };
    } catch (err) {
      if (reqGen !== generation) {
        return { ok: false, reason: 'STALE' };
      }

      const isTimeout = err?.code === 'COMMAND_TIMEOUT' || /Délai dépassé/i.test(String(err?.message));
      if (isTimeout) {
        const rec = await recoverAfterTimeout(desiredDraft, reqGen);
        return { ok: rec.recovered, recovered: rec.recovered, reason: rec.recovered ? 'RECOVERED' : 'TIMEOUT' };
      }

      const errMsg = err?.message || 'Erreur de communication USB avec le CoreS3.';
      const stillConnected = getState()?.connectionState === 'connected';
      setSyncState(stillConnected ? 'error' : 'idle', {
        stage: stillConnected ? 'response_lost' : 'disconnected',
        error: stillConnected ? errMsg : '',
        canRetry: stillConnected,
      });
      if (stillConnected) {
        onNotice('error', errMsg, 0);
      }
      return { ok: false, reason: 'ERROR' };
    } finally {
      inFlight = false;
      if (pendingFollowUp && getState()?.connectionState === 'connected') {
        pendingFollowUp = false;
        scheduleApply({ debounceMs: 80 });
      }
    }
  }

  /**
   * Notifié par app.js à chaque événement firmware (config_applied, session_changed, status_changed, error).
   */
  function notifyDeviceEvent(ev, data = {}) {
    const state = getState();

    if (ev === 'config_applied') {
      if (phase === 'reconnecting' || phase === 'sending' || phase === 'error') {
        setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
      }
      return;
    }

    if (ev === 'session_changed' && data.ready === true && phase === 'reconnecting') {
      setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
      return;
    }

    if (ev === 'status_changed' && data.state === 'READY') {
      if (phase === 'reconnecting') {
        setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
      }
      if (deferredPending && !inFlight && state?.connectionState === 'connected') {
        deferredPending = false;
        scheduleApply({ debounceMs: 100 });
      }
      return;
    }

    if (ev === 'error' && (data.code === 'RECONNECT_TIMEOUT' || data.code === 'PROFILE_APPLY_FAILED')) {
      setSyncState('error', {
        stage: 'rejected',
        error: data.message || 'Échec de synchronisation sur le CoreS3.',
        canRetry: true,
      });
    }
  }

  /**
   * Notifié par serialClient.js si une réponse tardive arrive après un timeout.
   */
  function notifyLateResponse({ cmd, msg }) {
    if (cmd !== 'apply_config' || !msg) return;
    if (msg.ok && msg.data?.active) {
      const remoteActive = stripSecretsAndUnknownFields(msg.data.active);
      onAppliedConfig(remoteActive);
      const st = getState();
      if (st?.draftConfig && configsEqual(st.draftConfig, remoteActive)) {
        setSyncState('idle', { stage: 'applied', error: '', canRetry: false });
        onNotice('success', 'Réponse tardive reçue : configuration synchronisée.', 3500);
      }
    }
  }

  function retry() {
    canRetry = false;
    lastError = '';
    return flushNow();
  }

  return {
    scheduleApply,
    flushNow,
    retry,
    cancelPending,
    resetOnDisconnect,
    notifyDeviceEvent,
    notifyLateResponse,
    getSyncState,
  };
}
