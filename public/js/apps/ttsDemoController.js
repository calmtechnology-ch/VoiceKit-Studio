/**
 * Contrôleur de cycle de vie pour la démo « Faire parler le CoreS3 » (TTS).
 *
 * Garanties :
 * - Un identifiant local monotone d'essai invalide promesses, réponses tardives et minuteries obsolètes.
 * - Aucun double lancement simultané ; STOP reste disponible en préparation, en attente et en lecture.
 * - Une réponse positive à `test_voice` place l'essai en attente (`waiting`), jamais en `speaking` forcé.
 * - Le parcours nominal se termine immédiatement sur `audio_finished` (sans sondage `get_status`).
 * - Récupération bornée par `get_status` frais en cas de perte d'événement, sans jamais simuler
 *   une fin réussie sur timeout fixe ni tronquer une longue phrase confirmée active (`audioPlaying === true`).
 * - Aucun texte saisi, aucune clé API ni aucun identifiant réseau dans les traces de diagnostic.
 */

export const DEFAULT_TTS_DEMO_TIMINGS = Object.freeze({
  /** Délai avant le premier contrôle `get_status` si `audio_started` n'a pas encore été reçu. */
  startCheckDelayMs: 3000,
  /** Intervalle entre deux contrôles `get_status` tant que le démarrage n'est pas confirmé. */
  startPollIntervalMs: 2000,
  /** Délai maximal d'attente de confirmation du démarrage avant passage en état indéterminé. */
  startTimeoutMs: 12000,
  /** Délai après démarrage confirmé avant le premier contrôle `get_status` de secours si `audio_finished` manque. */
  finishPollDelayMs: 4000,
  /** Intervalle de contrôle `get_status` tant que le CoreS3 confirme `audioPlaying === true`. */
  finishPollIntervalMs: 2500,
  /** Nombre maximal d'erreurs ou réponses `get_status` inexploitable consécutives avant sortie indéterminée. */
  maxStatusErrors: 2,
  /** Plafond de sécurité contre un drapeau firmware bloqué indéfiniment (passe en indéterminé, jamais en succès). */
  maxSpeakingDurationMs: 180000,
  /** Fenêtre après un STOP durant laquelle un `audio_finished` avant démarrage confirmé est vérifié par `get_status`. */
  recentStopWindowMs: 4000,
});

export function createTtsDemoController({
  serial,
  getState,
  isOnTtsView,
  applyTemporaryConfig,
  onRender,
  onSyncAudioPlaying = () => {},
  onSyncDeviceStatus = () => {},
  onToast = () => {},
  onLog = () => {},
  translate = (key) => key,
  now = () => Date.now(),
  timings: timingOverrides = null,
} = {}) {
  const timings = {
    ...DEFAULT_TTS_DEMO_TIMINGS,
    ...(timingOverrides || {}),
  };

  let attemptSeq = 0;
  let activeAttempt = null;
  let lastStopAt = 0;

  function logTrace(level, msg) {
    try {
      onLog(level, 'TTS', msg);
    } catch {
      // Ne jamais perturber le flux TTS sur erreur de trace
    }
  }

  function clearAttemptTimers(attempt) {
    if (!attempt) return;
    if (attempt.pollTimer !== null) {
      clearTimeout(attempt.pollTimer);
      attempt.pollTimer = null;
    }
    if (attempt.waitTimer !== null) {
      clearTimeout(attempt.waitTimer);
      attempt.waitTimer = null;
    }
    if (typeof attempt.cancelWait === 'function') {
      const cancel = attempt.cancelWait;
      attempt.cancelWait = null;
      cancel();
    }
  }

  function isCurrent(attemptId) {
    return Boolean(activeAttempt && activeAttempt.id === attemptId);
  }

  function setPhase(phase, error = '') {
    const st = getState();
    if (!st?.ttsDemo) return;
    st.ttsDemo.phase = phase;
    st.ttsDemo.error = error;
  }

  function waitCancellable(ms, attemptId) {
    return new Promise((resolve) => {
      if (!isCurrent(attemptId) || ms <= 0) {
        resolve(false);
        return;
      }
      const attempt = activeAttempt;
      const done = (completed) => {
        if (attempt.waitTimer !== null) {
          clearTimeout(attempt.waitTimer);
          attempt.waitTimer = null;
        }
        attempt.cancelWait = null;
        resolve(completed);
      };
      attempt.cancelWait = () => done(false);
      attempt.waitTimer = setTimeout(() => done(true), ms);
    });
  }

  function finishAttempt(attempt, { phase, error = '', audioPlaying = null, source = '' }) {
    if (!attempt || !isCurrent(attempt.id)) return;
    clearAttemptTimers(attempt);
    attempt.finished = true;
    activeAttempt = null;

    if (typeof audioPlaying === 'boolean') {
      onSyncAudioPlaying(audioPlaying);
    }

    setPhase(phase, error);
    const elapsedMs = Math.max(0, now() - attempt.createdAt);
    logTrace(
      phase === 'uncertain' || error ? 'warn' : 'info',
      `attempt=#${attempt.id} phase=${phase} source=${source} started=${attempt.startConfirmed} elapsed=${elapsedMs}ms`
    );
    onRender();
  }

  function schedulePoll(attempt, delayMs) {
    if (!attempt || !isCurrent(attempt.id)) return;
    if (attempt.pollTimer !== null) {
      clearTimeout(attempt.pollTimer);
      attempt.pollTimer = null;
    }
    attempt.pollTimer = setTimeout(() => {
      attempt.pollTimer = null;
      runStatusPoll(attempt.id);
    }, Math.max(0, delayMs));
  }

  function confirmStart(attempt, source) {
    if (!attempt || !isCurrent(attempt.id)) return;
    if (attempt.startConfirmed) return;

    attempt.startConfirmed = true;
    attempt.startedAt = now();
    attempt.consecutiveStatusErrors = 0;
    onSyncAudioPlaying(true);
    setPhase('speaking', '');
    logTrace(
      'info',
      `attempt=#${attempt.id} phase=speaking source=${source} elapsed=${Math.max(0, attempt.startedAt - attempt.createdAt)}ms`
    );
    schedulePoll(attempt, timings.finishPollDelayMs);
    onRender();
  }

  async function runStatusPoll(attemptId) {
    if (!isCurrent(attemptId)) return;
    const attempt = activeAttempt;
    const st = getState();
    if (!st || st.connectionState !== 'connected' || !isOnTtsView()) {
      cleanup({ reason: 'not_active' });
      return;
    }

    // Ne pas dépasser le plafond de sécurité en cas d'état figé
    if (attempt.startConfirmed && now() - attempt.startedAt >= timings.maxSpeakingDurationMs) {
      finishAttempt(attempt, {
        phase: 'uncertain',
        error: translate('tts.error.finishUncertain'),
        source: 'max_speaking_ceiling',
      });
      return;
    }

    const reqSeq = ++attempt.statusReqSeq;
    const sentWhileStarted = attempt.startConfirmed;

    let resp = null;
    let failed = false;
    try {
      resp = await serial.getStatus();
    } catch {
      failed = true;
    }

    if (!isCurrent(attemptId) || attempt.statusReqSeq !== reqSeq) {
      return;
    }

    const hasValidBool = Boolean(!failed && resp?.ok && resp.data && typeof resp.data.audioPlaying === 'boolean');

    if (hasValidBool) {
      attempt.consecutiveStatusErrors = 0;
      onSyncDeviceStatus(resp.data);

      if (resp.data.audioPlaying === true) {
        if (!attempt.startConfirmed) {
          confirmStart(attempt, 'get_status');
        } else {
          // Lecture longue confirmée active : maintenir speaking et recontrôler plus tard
          schedulePoll(attempt, timings.finishPollIntervalMs);
        }
        return;
      }

      // audioPlaying === false explicitement
      if (sentWhileStarted && attempt.startConfirmed) {
        finishAttempt(attempt, {
          phase: 'done',
          error: '',
          audioPlaying: false,
          source: 'get_status_recovery',
        });
        return;
      }

      // audioPlaying === false avant confirmation du démarrage : ne vaut PAS fin de lecture
      if (now() - attempt.commandSentAt >= timings.startTimeoutMs) {
        finishAttempt(attempt, {
          phase: 'uncertain',
          error: translate('tts.error.startUncertain'),
          source: 'start_timeout',
        });
        return;
      }
      schedulePoll(attempt, timings.startPollIntervalMs);
      return;
    }

    // Réponse absente, refusée, erreur transport ou champ audioPlaying absent
    attempt.consecutiveStatusErrors += 1;
    logTrace(
      'warn',
      `attempt=#${attempt.id} get_status_invalid errors=${attempt.consecutiveStatusErrors}/${timings.maxStatusErrors} started=${attempt.startConfirmed}`
    );

    if (attempt.consecutiveStatusErrors >= timings.maxStatusErrors) {
      finishAttempt(attempt, {
        phase: 'uncertain',
        error: translate(attempt.startConfirmed ? 'tts.error.finishUncertain' : 'tts.error.startUncertain'),
        source: 'status_errors',
      });
      return;
    }

    if (!attempt.startConfirmed && now() - attempt.commandSentAt >= timings.startTimeoutMs) {
      finishAttempt(attempt, {
        phase: 'uncertain',
        error: translate('tts.error.startUncertain'),
        source: 'start_timeout_error',
      });
      return;
    }

    schedulePoll(
      attempt,
      attempt.startConfirmed ? timings.finishPollIntervalMs : timings.startPollIntervalMs
    );
  }

  async function verifyAmbiguousFinish(attemptId) {
    if (!isCurrent(attemptId)) return;
    const attempt = activeAttempt;
    const reqSeq = ++attempt.statusReqSeq;

    let resp = null;
    try {
      resp = await serial.getStatus();
    } catch {
      return;
    }

    if (!isCurrent(attemptId) || attempt.statusReqSeq !== reqSeq) {
      return;
    }

    if (resp?.ok && resp.data && typeof resp.data.audioPlaying === 'boolean') {
      onSyncDeviceStatus(resp.data);
      if (resp.data.audioPlaying === true) {
        confirmStart(attempt, 'ambiguous_finish_still_playing');
      } else {
        finishAttempt(attempt, {
          phase: 'done',
          error: '',
          audioPlaying: false,
          source: 'audio_finished_verified',
        });
      }
    }
  }

  async function speak() {
    const st = getState();
    if (!st?.ttsDemo) return;

    // Empêcher le double lancement tant qu'un essai est actif
    if (activeAttempt) {
      return;
    }

    const text = String(st.ttsDemo.text || '').trim();
    if (!text) {
      setPhase('idle', translate('tts.error.empty'));
      onRender();
      return;
    }
    if (st.connectionState !== 'connected') {
      setPhase('idle', translate('tts.error.disconnected'));
      onRender();
      return;
    }

    const attemptId = ++attemptSeq;
    const attempt = {
      id: attemptId,
      createdAt: now(),
      commandSent: false,
      commandSentAt: 0,
      commandAccepted: false,
      startConfirmed: false,
      startedAt: 0,
      finished: false,
      statusReqSeq: 0,
      consecutiveStatusErrors: 0,
      pollTimer: null,
      waitTimer: null,
      cancelWait: null,
    };
    activeAttempt = attempt;

    setPhase('preparing', '');
    logTrace('info', `attempt=#${attemptId} phase=preparing`);
    onRender();

    try {
      await applyTemporaryConfig(
        {
          provider: st.ttsDemo.provider,
          voice: st.ttsDemo.voice,
          language: st.ttsDemo.language,
          volume: st.ttsDemo.volume,
        },
        {
          isCancelled: () => !isCurrent(attemptId),
          wait: (ms) => waitCancellable(ms, attemptId),
        }
      );

      // Vérifier l'essai après la préparation (ex. STOP ou sortie pendant apply_config)
      if (!isCurrent(attemptId)) {
        return;
      }

      if (getState()?.connectionState !== 'connected' || !isOnTtsView()) {
        cleanup({ reason: 'left_before_test_voice' });
        return;
      }

      attempt.commandSent = true;
      attempt.commandSentAt = now();
      setPhase('waiting', '');
      schedulePoll(attempt, timings.startCheckDelayMs);
      logTrace('info', `attempt=#${attemptId} phase=waiting cmd=test_voice`);
      onRender();

      const resp = await serial.testVoice(text);

      // Si déjà terminé, arrêté, annulé ou remplacé avant la réponse : ignorer complètement
      if (!isCurrent(attemptId)) {
        return;
      }

      if (!resp?.ok) {
        const msg = resp?.message || translate('tts.error.failed');
        finishAttempt(attempt, {
          phase: 'idle',
          error: msg,
          source: 'test_voice_rejected',
        });
        onToast('error', msg, 5000);
        return;
      }

      attempt.commandAccepted = true;
      // Ne jamais forcer `speaking` si le démarrage réel n'est pas encore confirmé
      if (!attempt.startConfirmed && getState()?.ttsDemo?.phase !== 'waiting') {
        setPhase('waiting', '');
        onRender();
      }
    } catch (err) {
      if (!isCurrent(attemptId)) {
        return;
      }
      const msg = err?.message || translate('tts.error.failed');
      finishAttempt(attempt, {
        phase: 'idle',
        error: msg,
        source: 'speak_exception',
      });
      onToast('error', msg, 5000);
    }
  }

  async function stop() {
    const prev = activeAttempt;
    attemptSeq += 1;
    if (prev) {
      clearAttemptTimers(prev);
      prev.finished = true;
      activeAttempt = null;
    }
    lastStopAt = now();
    onSyncAudioPlaying(false);
    setPhase('stopped', '');
    logTrace('info', `attempt=#${prev ? prev.id : 0} phase=stopped`);
    onRender();

    if (getState()?.connectionState === 'connected') {
      await serial.stop().catch(() => {});
    }
  }

  function handleEvent(ev, data = {}) {
    if (!activeAttempt || !activeAttempt.commandSent || !isOnTtsView()) {
      return false;
    }

    const attempt = activeAttempt;

    if (ev === 'audio_started') {
      confirmStart(attempt, 'audio_started');
      return true;
    }

    if (ev === 'audio_finished') {
      if (attempt.startConfirmed) {
        finishAttempt(attempt, {
          phase: 'done',
          error: '',
          audioPlaying: false,
          source: 'audio_finished',
        });
        return true;
      }

      // Fin reçue sans début préalable : vérifier si un STOP récent rend l'événement ambigu
      const ambiguous = lastStopAt > 0 && now() - lastStopAt <= timings.recentStopWindowMs;
      if (ambiguous) {
        logTrace('info', `attempt=#${attempt.id} ambiguous_audio_finished verifying_status=true`);
        verifyAmbiguousFinish(attempt.id);
        return true;
      }

      finishAttempt(attempt, {
        phase: 'done',
        error: '',
        audioPlaying: false,
        source: 'audio_finished_without_start',
      });
      return true;
    }

    if (ev === 'status_changed') {
      if (typeof data?.audioPlaying !== 'boolean') {
        return false;
      }
      if (data.audioPlaying === true) {
        if (!attempt.startConfirmed) {
          confirmStart(attempt, 'status_changed');
          return true;
        }
        attempt.consecutiveStatusErrors = 0;
        return false;
      }
      // data.audioPlaying === false : uniquement valide après confirmation de démarrage
      if (attempt.startConfirmed) {
        finishAttempt(attempt, {
          phase: 'done',
          error: '',
          audioPlaying: false,
          source: 'status_changed_idle',
        });
        return true;
      }
      return false;
    }

    if (ev === 'error') {
      const code = String(data?.code || '');
      if (code === 'VOICE_ERROR' || code === 'PROFILE_APPLY_FAILED' || code === 'RECONNECT_TIMEOUT') {
        const msg = data?.message || translate('tts.error.failed');
        finishAttempt(attempt, {
          phase: 'idle',
          error: msg,
          audioPlaying: false,
          source: `device_error_${code}`,
        });
        return true;
      }
    }

    return false;
  }

  function cleanup({ reason = 'cleanup' } = {}) {
    const prev = activeAttempt;
    attemptSeq += 1;
    if (prev) {
      clearAttemptTimers(prev);
      prev.finished = true;
      activeAttempt = null;
      logTrace('info', `attempt=#${prev.id} cleanup reason=${reason}`);
    }
    setPhase('idle', '');
  }

  return {
    speak,
    stop,
    handleEvent,
    cleanup,
    hasActiveAttempt: () => Boolean(activeAttempt),
    getActiveAttemptId: () => (activeAttempt ? activeAttempt.id : null),
  };
}
