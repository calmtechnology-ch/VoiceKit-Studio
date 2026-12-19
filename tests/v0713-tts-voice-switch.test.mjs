import assert from 'node:assert/strict';
import test from 'node:test';

import { tExample } from '../public/js/apps/examplesI18n.js';
import {
  DEFAULT_TTS_DEMO_TIMINGS,
  createTtsDemoController,
} from '../public/js/apps/ttsDemoController.js';

async function flushMicrotasks(turns = 8) {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

async function advanceTimers(t, totalMs, stepMs = 50) {
  let remaining = totalMs;
  while (remaining > 0) {
    const dt = Math.min(stepMs, remaining);
    t.mock.timers.tick(dt);
    await flushMicrotasks();
    remaining -= dt;
  }
}

function createSimulatedHarness(overrides = {}) {
  const initialActive = {
    provider: 'openai',
    voice: 'echo',
    language: 'fr-CH',
    volume: 81,
    muted: false,
    ...(overrides.initialActive || {}),
  };

  const state = {
    connectionState: 'connected',
    configuringAppId: 'tts-speak',
    deviceInfo: { deviceId: 'cores3-oscar-01', version: '0.5.1' },
    appliedConfig: { ...initialActive },
    deviceStatus: {
      state: 'READY',
      sessionState: 'PRET',
      interactionState: 'READY',
      provider: initialActive.provider,
      voice: initialActive.voice,
      language: initialActive.language,
      volume: initialActive.volume,
      muted: false,
      wifiConnected: true,
      openaiKeyAvailable: true,
      geminiKeyAvailable: true,
      micActive: false,
      audioPlaying: false,
      ...(overrides.deviceStatus || {}),
    },
    ttsDemo: {
      text: 'Bonjour Philippe, voici un essai après le changement de voix.',
      provider: initialActive.provider,
      voice: initialActive.voice,
      language: initialActive.language,
      volume: initialActive.volume,
      phase: 'idle',
      error: '',
      ...(overrides.ttsDemo || {}),
    },
  };

  const calls = [];
  const logs = [];
  const toasts = [];
  const phases = [];
  let onTtsView = true;

  const serial = {
    applyConfig: async (cfg, opts) => {
      calls.push({ cmd: 'apply_config', cfg: { ...cfg }, opts });
      if (overrides.onApplyConfig) {
        return overrides.onApplyConfig(cfg, state, ctrl);
      }
      state.appliedConfig = { ...state.appliedConfig, ...cfg };
      state.deviceStatus = {
        ...state.deviceStatus,
        provider: cfg.provider,
        voice: cfg.voice,
        language: cfg.language,
        volume: cfg.volume,
        muted: false,
      };
      return { ok: true, data: { accepted: true, async: false, active: { ...state.appliedConfig } } };
    },
    getStatus: async () => {
      calls.push({ cmd: 'get_status' });
      if (overrides.onGetStatus) {
        return overrides.onGetStatus(state, ctrl);
      }
      return { ok: true, data: { ...state.deviceStatus } };
    },
    testVoice: async (text) => {
      calls.push({ cmd: 'test_voice', text });
      if (overrides.onTestVoice) {
        return overrides.onTestVoice(text, state, ctrl);
      }
      return { ok: true, data: { accepted: true, async: true } };
    },
    stop: async () => {
      calls.push({ cmd: 'stop' });
      if (overrides.onStop) return overrides.onStop();
      return { ok: true, data: { stopped: true } };
    },
  };

  const ctrl = createTtsDemoController({
    serial,
    getState: () => state,
    isOnTtsView: () => onTtsView,
    applyTemporaryConfig: async (cfg) => serial.applyConfig(cfg),
    onRender: () => {
      phases.push(state.ttsDemo.phase);
    },
    onSyncAudioPlaying: (playing) => {
      state.deviceStatus.audioPlaying = Boolean(playing);
    },
    onSyncDeviceStatus: (ds) => {
      state.deviceStatus = { ...state.deviceStatus, ...ds };
    },
    onToast: (tone, msg) => toasts.push({ tone, msg }),
    onLog: (level, source, msg) => logs.push({ level, source, msg }),
    translate: (key) => tExample(key, Boolean(overrides.en)),
    now: overrides.now || (() => Date.now()),
    timings: overrides.timings || null,
  });

  return {
    state,
    calls,
    logs,
    toasts,
    phases,
    ctrl,
    setOnTtsView: (v) => {
      onTtsView = v;
    },
  };
}

test('v0.7.1.3 — Echo -> Ballad avec reconnexion de 3 secondes (horloge simulée) : 1 clic, Préparation visible, 0 alerte rouge, 1 lecture', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  let reconnecting = false;
  let playedCount = 0;

  const h = createSimulatedHarness({
    ttsDemo: { voice: 'ballad' },
    onApplyConfig: async (cfg, st, ctrl) => {
      reconnecting = true;
      st.deviceStatus.state = 'AI_CONNECTING';
      st.deviceStatus.sessionState = 'CONNEXION_SERVICE';
      st.deviceStatus.voice = cfg.voice;
      setTimeout(() => {
        reconnecting = false;
        st.deviceStatus.state = 'READY';
        st.deviceStatus.sessionState = 'PRET';
        ctrl.handleEvent('config_applied', {
          provider: cfg.provider,
          voice: cfg.voice,
          language: cfg.language,
          confirmed: true,
        });
        ctrl.handleEvent('session_changed', {
          provider: cfg.provider,
          sessionState: 'PRET',
          ready: true,
        });
        ctrl.handleEvent('status_changed', { ...st.deviceStatus });
      }, 3000);
      return { ok: true, data: { accepted: true, async: true } };
    },
    onTestVoice: async (_text, _st, ctrl) => {
      if (reconnecting) {
        return {
          ok: false,
          error: 'RECONNECTING',
          message: 'Reconnexion de la session IA en cours, veuillez patienter.',
        };
      }
      playedCount += 1;
      setTimeout(() => {
        ctrl.handleEvent('audio_started', { latencyMs: 80 });
        setTimeout(() => {
          ctrl.handleEvent('audio_finished', { ok: true });
        }, 500);
      }, 50);
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  const speakPromise = h.ctrl.speak();
  await flushMicrotasks();

  // Pendant la reconnexion : phase reconnecting (« Préparation de la voix… »), aucune erreur
  assert.equal(h.state.ttsDemo.phase, 'reconnecting');
  assert.equal(h.state.ttsDemo.error, '');
  assert.equal(h.toasts.length, 0);

  // Avancer de 1 500 ms : toujours en préparation (l'ancien délai fixe de 1 200 ms aurait échoué)
  await advanceTimers(t, 1500, 100);
  assert.equal(h.state.ttsDemo.phase, 'reconnecting');
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 0);

  // Avancer jusqu'à 3 000 ms + lecture audio
  await advanceTimers(t, 2500, 100);
  await speakPromise;

  assert.equal(h.calls.filter((c) => c.cmd === 'apply_config').length, 1);
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 1);
  assert.equal(playedCount, 1);
  assert.equal(h.toasts.filter((x) => x.tone === 'error').length, 0);
  assert.equal(h.state.ttsDemo.phase, 'done');
  assert.equal(h.state.ttsDemo.error, '');

  // Zéro texte prononcé dans les logs
  for (const log of h.logs) {
    assert.ok(!log.msg.includes('Bonjour Philippe'));
  }
});

test('v0.7.1.3 — Session prête immédiatement, voix inchangée : 0 apply_config, 0 pause 1,2 s, 3 lectures successives sans STOP', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const h = createSimulatedHarness();

  for (let i = 1; i <= 3; i += 1) {
    const startTs = Date.now();
    await h.ctrl.speak();
    const elapsedMs = Date.now() - startTs;
    assert.equal(elapsedMs, 0, 'Aucune pause fixe lorsque la session est déjà prête');
    assert.equal(h.state.ttsDemo.phase, 'waiting');

    h.ctrl.handleEvent('audio_started', {});
    assert.equal(h.state.ttsDemo.phase, 'speaking');
    h.ctrl.handleEvent('audio_finished', {});
    assert.equal(h.state.ttsDemo.phase, 'done');
  }

  assert.equal(h.calls.filter((c) => c.cmd === 'apply_config').length, 0);
  assert.equal(h.calls.filter((c) => c.cmd === 'get_status').length, 0);
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 3);
  assert.equal(h.calls.filter((c) => c.cmd === 'stop').length, 0);
});

test('v0.7.1.3 — Ancien état READY puis session en connexion + retour Echo -> Ballad -> Echo', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  let reconnecting = false;
  const spokenVoices = [];

  const h = createSimulatedHarness({
    onApplyConfig: async (cfg, st, ctrl) => {
      reconnecting = true;
      // Simule un ancien état READY qui reste brièvement avant le passage en AI_CONNECTING
      st.deviceStatus.voice = cfg.voice;
      setTimeout(() => {
        st.deviceStatus.state = 'AI_CONNECTING';
        st.deviceStatus.sessionState = 'CONNEXION_SERVICE';
        ctrl.handleEvent('status_changed', { ...st.deviceStatus });
      }, 100);
      setTimeout(() => {
        reconnecting = false;
        st.deviceStatus.state = 'READY';
        st.deviceStatus.sessionState = 'PRET';
        ctrl.handleEvent('config_applied', {
          provider: cfg.provider,
          voice: cfg.voice,
          language: cfg.language,
          confirmed: true,
        });
        ctrl.handleEvent('session_changed', {
          provider: cfg.provider,
          sessionState: 'PRET',
          ready: true,
        });
        ctrl.handleEvent('status_changed', { ...st.deviceStatus });
      }, 1600);
      return { ok: true, data: { accepted: true, async: true } };
    },
    onTestVoice: async (_text, st, ctrl) => {
      if (reconnecting) {
        return { ok: false, error: 'RECONNECTING', message: 'Reconnexion en cours.' };
      }
      spokenVoices.push(st.deviceStatus.voice);
      setTimeout(() => {
        ctrl.handleEvent('audio_started', {});
        setTimeout(() => ctrl.handleEvent('audio_finished', {}), 50);
      }, 10);
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  // 1. Echo -> Ballad
  h.state.ttsDemo.voice = 'ballad';
  const p1 = h.ctrl.speak();
  // À t=50ms, deviceStatus est encore READY (ancien état), mais test_voice ne doit PAS partir !
  await advanceTimers(t, 50, 25);
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 0);

  await advanceTimers(t, 2000, 100);
  await p1;
  assert.equal(h.state.ttsDemo.phase, 'done');

  // 2. Ballad -> Echo (ne doit PAS confondre avec le profil permanent Oscar = echo)
  h.state.ttsDemo.voice = 'echo';
  const p2 = h.ctrl.speak();
  await advanceTimers(t, 50, 25);
  assert.equal(h.calls.filter((c) => c.cmd === 'apply_config').length, 2);
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 1);

  await advanceTimers(t, 2000, 100);
  await p2;
  assert.equal(h.state.ttsDemo.phase, 'done');

  assert.deepEqual(spokenVoices, ['ballad', 'echo']);
  assert.equal(h.toasts.filter((x) => x.tone === 'error').length, 0);
});

test('v0.7.1.3 — RECONNECTING puis prêt et variante SESSION_NOT_READY en contexte transitoire : relance bornée sans réappliquer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  let rejectQueue = [
    { ok: false, error: 'RECONNECTING', message: 'Reconnexion de la session IA en cours, veuillez patienter.' },
    { ok: false, error: 'SESSION_NOT_READY', message: 'Session IA non prete (CONNEXION_SERVICE).' },
  ];
  let accepted = 0;

  const h = createSimulatedHarness({
    ttsDemo: { voice: 'ballad' },
    onApplyConfig: async (cfg, st) => {
      st.deviceStatus.voice = cfg.voice;
      st.deviceStatus.state = 'READY';
      st.deviceStatus.sessionState = 'PRET';
      return { ok: true, data: { accepted: true, async: true } };
    },
    onTestVoice: async (_text, _st, ctrl) => {
      if (rejectQueue.length > 0) {
        return rejectQueue.shift();
      }
      accepted += 1;
      setTimeout(() => {
        ctrl.handleEvent('audio_started', {});
        setTimeout(() => ctrl.handleEvent('audio_finished', {}), 40);
      }, 10);
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  const p = h.ctrl.speak();
  // Laisser passer la préparation initiale + 2 relances bornées
  await advanceTimers(t, 4500, 100);
  await p;

  assert.equal(h.calls.filter((c) => c.cmd === 'apply_config').length, 1, 'Ne doit pas réappliquer apply_config lors des relances');
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 3, '1 essai initial + 2 relances');
  assert.equal(accepted, 1, 'Une seule commande acceptée');
  assert.equal(h.toasts.filter((x) => x.tone === 'error').length, 0, 'Aucun toast rouge intermédiaire');
  assert.equal(h.state.ttsDemo.phase, 'done');
});

test('v0.7.1.3 — Timeout USB / réponse perdue sur test_voice : aucune réémission automatique (zéro doublon)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const h = createSimulatedHarness({
    onTestVoice: async () => {
      const err = new Error('Délai dépassé pour la commande « test_voice ».');
      err.code = 'COMMAND_TIMEOUT';
      throw err;
    },
    onGetStatus: async (st) => ({
      ok: true,
      data: { ...st.deviceStatus, audioPlaying: false },
    }),
  });

  await h.ctrl.speak();

  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 1, 'Jamais renvoyer test_voice après timeout');
  assert.equal(h.state.ttsDemo.phase, 'uncertain');
  assert.ok(h.state.ttsDemo.error.length > 0);
});

test('v0.7.1.3 — Double clic pendant préparation : un seul départ, aucun doublon', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const h = createSimulatedHarness({
    ttsDemo: { voice: 'ballad' },
    onApplyConfig: async (cfg, st) => {
      st.deviceStatus.voice = cfg.voice;
      st.deviceStatus.state = 'AI_CONNECTING';
      st.deviceStatus.sessionState = 'CONNEXION_SERVICE';
      setTimeout(() => {
        st.deviceStatus.state = 'READY';
        st.deviceStatus.sessionState = 'PRET';
      }, 600);
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  const p1 = h.ctrl.speak();
  const p2 = h.ctrl.speak();
  await p2;

  await advanceTimers(t, 1600, 100);
  await p1;

  assert.equal(h.calls.filter((c) => c.cmd === 'apply_config').length, 1);
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 1);
  h.ctrl.cleanup({ reason: 'test_end' });
});

test('v0.7.1.3 — STOP pendant reconnexion annule immédiatement tout envoi ultérieur', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const h = createSimulatedHarness({
    ttsDemo: { voice: 'ballad' },
    onApplyConfig: async (cfg, st, ctrl) => {
      st.deviceStatus.voice = cfg.voice;
      st.deviceStatus.state = 'AI_CONNECTING';
      st.deviceStatus.sessionState = 'CONNEXION_SERVICE';
      setTimeout(() => {
        st.deviceStatus.state = 'READY';
        st.deviceStatus.sessionState = 'PRET';
        ctrl.handleEvent('session_changed', { provider: 'openai', sessionState: 'PRET', ready: true });
      }, 2000);
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  const p = h.ctrl.speak();
  await flushMicrotasks();
  assert.equal(h.state.ttsDemo.phase, 'reconnecting');

  await h.ctrl.stop();
  assert.equal(h.state.ttsDemo.phase, 'stopped');

  await advanceTimers(t, 5000, 200);
  await p;

  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 0);
  assert.equal(h.state.ttsDemo.phase, 'stopped');
});

test('v0.7.1.3 — Budget global de 15 s (horloge simulée) : session jamais prête sort proprement en FR/EN sans boucle', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const h = createSimulatedHarness({
    ttsDemo: { voice: 'ballad' },
    onApplyConfig: async (cfg, st) => {
      st.deviceStatus.voice = cfg.voice;
      st.deviceStatus.state = 'AI_CONNECTING';
      st.deviceStatus.sessionState = 'CONNEXION_SERVICE';
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  const p = h.ctrl.speak();
  // Avancer jusqu'à dépasser le budget global de 15 000 ms
  await advanceTimers(t, 16000, 200);
  await p;

  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 0);
  assert.equal(h.state.ttsDemo.phase, 'idle');
  assert.ok(h.state.ttsDemo.error.includes('session vocale'));
  assert.equal(h.ctrl.hasActiveAttempt(), false);

  // Vérifier qu'aucun get_status supplémentaire ne part après expiration
  const statusCountAtEnd = h.calls.filter((c) => c.cmd === 'get_status').length;
  await advanceTimers(t, 5000, 200);
  assert.equal(h.calls.filter((c) => c.cmd === 'get_status').length, statusCountAtEnd);
});

test('v0.7.1.3 — Erreurs non transitoires (clé absente, Wi-Fi coupé) : échec immédiat sans attente ni relance', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  // 1. Clé API absente
  const hNoKey = createSimulatedHarness({
    deviceStatus: { openaiKeyAvailable: false },
  });
  await hNoKey.ctrl.speak();
  assert.equal(hNoKey.calls.length, 0);
  assert.equal(hNoKey.state.ttsDemo.phase, 'idle');
  assert.ok(hNoKey.state.ttsDemo.error.includes('clé API'));

  // 2. Wi-Fi déconnecté
  const hNoWifi = createSimulatedHarness({
    deviceStatus: { wifiConnected: false },
  });
  await hNoWifi.ctrl.speak();
  assert.equal(hNoWifi.calls.length, 0);
  assert.equal(hNoWifi.state.ttsDemo.phase, 'idle');
  assert.ok(hNoWifi.state.ttsDemo.error.includes('Wi-Fi'));
});

test('v0.7.1.3 — Changement de volume seul (81 -> 67 %) : apply_config rapide sans reconnexion forcée', async () => {
  const h = createSimulatedHarness({
    ttsDemo: { volume: 67 },
  });

  await h.ctrl.speak();

  const applyCalls = h.calls.filter((c) => c.cmd === 'apply_config');
  assert.equal(applyCalls.length, 1);
  assert.equal(applyCalls[0].cfg.volume, 67);
  assert.equal(applyCalls[0].cfg.expectsReconnect, false);
  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 1);
  assert.equal(h.phases.includes('reconnecting'), false);
  h.ctrl.cleanup({ reason: 'test_end' });
});

test('v0.7.1.3 — Sortie ou déconnexion pendant attente : aucun envoi tardif ni minuterie résiduelle', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });

  const h = createSimulatedHarness({
    ttsDemo: { voice: 'ballad' },
    onApplyConfig: async (cfg, st) => {
      st.deviceStatus.voice = cfg.voice;
      st.deviceStatus.state = 'AI_CONNECTING';
      st.deviceStatus.sessionState = 'CONNEXION_SERVICE';
      return { ok: true, data: { accepted: true, async: true } };
    },
  });

  const p = h.ctrl.speak();
  await flushMicrotasks();
  assert.equal(h.state.ttsDemo.phase, 'reconnecting');

  h.setOnTtsView(false);
  h.ctrl.cleanup({ reason: 'leave_example' });
  await p;

  const statusCountBefore = h.calls.filter((c) => c.cmd === 'get_status').length;
  await advanceTimers(t, 5000, 200);

  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 0);
  assert.equal(h.calls.filter((c) => c.cmd === 'get_status').length, statusCountBefore);
});
