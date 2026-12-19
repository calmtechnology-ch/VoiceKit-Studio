import assert from 'node:assert/strict';
import test from 'node:test';

import { tExample } from '../public/js/apps/examplesI18n.js';
import { createTtsDemoController } from '../public/js/apps/ttsDemoController.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createHarness(overrides = {}) {
  const state = {
    connectionState: 'connected',
    configuringAppId: 'tts-speak',
    deviceStatus: {
      state: 'READY',
      audioPlaying: false,
      provider: 'openai',
    },
    ttsDemo: {
      text: 'Bonjour Philippe, phrase de test confidentielle.',
      provider: 'openai',
      voice: 'ballad',
      language: 'fr-FR',
      volume: 81,
      phase: 'idle',
      error: '',
    },
    ...(overrides.state || {}),
  };

  const calls = [];
  const logs = [];
  const toasts = [];
  let renderCount = 0;
  let onTtsView = true;

  const serial = {
    testVoice: async (text) => {
      calls.push({ cmd: 'test_voice', text });
      if (overrides.onTestVoice) return overrides.onTestVoice(text);
      return { ok: true, data: { accepted: true, async: true } };
    },
    stop: async () => {
      calls.push({ cmd: 'stop' });
      if (overrides.onStop) return overrides.onStop();
      return { ok: true, data: { stopped: true } };
    },
    getStatus: async () => {
      calls.push({ cmd: 'get_status' });
      if (overrides.onGetStatus) return overrides.onGetStatus();
      return { ok: true, data: { ...state.deviceStatus } };
    },
  };

  const ctrl = createTtsDemoController({
    serial,
    getState: () => state,
    isOnTtsView: () => onTtsView,
    applyTemporaryConfig: async (cfg, helpers) => {
      calls.push({ cmd: 'apply_config', cfg });
      if (overrides.onApplyConfig) return overrides.onApplyConfig(cfg, helpers);
    },
    onRender: () => {
      renderCount += 1;
    },
    onSyncAudioPlaying: (playing) => {
      if (state.deviceStatus) state.deviceStatus.audioPlaying = Boolean(playing);
    },
    onSyncDeviceStatus: (ds) => {
      state.deviceStatus = { ...(state.deviceStatus || {}), ...ds };
    },
    onToast: (tone, msg) => toasts.push({ tone, msg }),
    onLog: (level, source, msg) => logs.push({ level, source, msg }),
    translate: (key) => tExample(key, Boolean(overrides.en)),
    timings: {
      startCheckDelayMs: 60,
      startPollIntervalMs: 40,
      startTimeoutMs: 180,
      finishPollDelayMs: 70,
      finishPollIntervalMs: 40,
      maxStatusErrors: 2,
      maxSpeakingDurationMs: 500,
      recentStopWindowMs: 400,
      ...(overrides.timings || {}),
    },
  });

  return {
    state,
    calls,
    logs,
    toasts,
    ctrl,
    getRenderCount: () => renderCount,
    setOnTtsView: (v) => {
      onTtsView = v;
    },
  };
}

test('v0.7.1.2 — Parcours nominal : waiting -> audio_started -> speaking -> audio_finished -> done sans get_status', async () => {
  const h = createHarness();

  await h.ctrl.speak();
  // Réponse positive test_voice laisse en waiting tant que audio_started n'est pas arrivé
  assert.equal(h.state.ttsDemo.phase, 'waiting');

  h.ctrl.handleEvent('audio_started', { latencyMs: 120 });
  assert.equal(h.state.ttsDemo.phase, 'speaking');
  assert.equal(h.state.deviceStatus.audioPlaying, true);

  h.ctrl.handleEvent('audio_finished', { ok: true });
  assert.equal(h.state.ttsDemo.phase, 'done');
  assert.equal(h.state.deviceStatus.audioPlaying, false);
  assert.equal(h.ctrl.hasActiveAttempt(), false);

  // Aucun appel get_status dans le parcours nominal
  assert.equal(h.calls.filter((c) => c.cmd === 'get_status').length, 0);

  // Aucune fuite du texte saisi dans les logs de diagnostic
  for (const entry of h.logs) {
    assert.ok(!entry.msg.includes('confidentielle'), 'Le texte saisi ne doit jamais figurer dans les traces');
  }
});

test('v0.7.1.2 — Ordre inversé : audio_started et audio_finished avant réponse tardive test_voice', async () => {
  let resolveTestVoice;
  const h = createHarness({
    onTestVoice: () =>
      new Promise((resolve) => {
        resolveTestVoice = resolve;
      }),
  });

  const speakPromise = h.ctrl.speak();
  await delay(10);
  assert.equal(h.state.ttsDemo.phase, 'waiting');

  h.ctrl.handleEvent('audio_started', {});
  assert.equal(h.state.ttsDemo.phase, 'speaking');

  h.ctrl.handleEvent('audio_finished', {});
  assert.equal(h.state.ttsDemo.phase, 'done');

  // Réponse tardive OK de test_voice : ne doit jamais remettre en speaking ou waiting
  resolveTestVoice({ ok: true, data: { accepted: true, async: true } });
  await speakPromise;

  assert.equal(h.state.ttsDemo.phase, 'done');
  assert.equal(h.ctrl.hasActiveAttempt(), false);
});

test('v0.7.1.2 — STOP pendant la préparation empêche tout appel test_voice différé', async () => {
  let resolveApply;
  const h = createHarness({
    onApplyConfig: () =>
      new Promise((resolve) => {
        resolveApply = resolve;
      }),
  });

  const speakPromise = h.ctrl.speak();
  await delay(10);
  assert.equal(h.state.ttsDemo.phase, 'preparing');

  await h.ctrl.stop();
  assert.equal(h.state.ttsDemo.phase, 'stopped');

  resolveApply();
  await speakPromise;

  assert.equal(h.calls.filter((c) => c.cmd === 'test_voice').length, 0);
  assert.equal(h.state.ttsDemo.phase, 'stopped');
});

test('v0.7.1.2 — Un événement audio_started/audio_finished hors essai actif n’affecte jamais la démo TTS', () => {
  const h = createHarness();
  assert.equal(h.state.ttsDemo.phase, 'idle');

  const handledStart = h.ctrl.handleEvent('audio_started', {});
  const handledFinish = h.ctrl.handleEvent('audio_finished', {});
  assert.equal(handledStart, false);
  assert.equal(handledFinish, false);
  assert.equal(h.state.ttsDemo.phase, 'idle');
});

test('v0.7.1.2 — Fin perdue : get_status frais avec audioPlaying=false après début confirmé débloque la démo', async () => {
  let deviceAudioPlaying = true;
  const h = createHarness({
    onGetStatus: async () => ({
      ok: true,
      data: { state: deviceAudioPlaying ? 'SPEAKING' : 'READY', audioPlaying: deviceAudioPlaying },
    }),
  });

  await h.ctrl.speak();
  h.ctrl.handleEvent('audio_started', {});
  assert.equal(h.state.ttsDemo.phase, 'speaking');

  // Premier sondage : audioPlaying=true maintient speaking (lecture longue)
  await delay(90);
  assert.equal(h.state.ttsDemo.phase, 'speaking');

  // Ensuite le CoreS3 a fini mais audio_finished est perdu
  deviceAudioPlaying = false;
  await delay(80);
  assert.equal(h.state.ttsDemo.phase, 'done');
  assert.equal(h.state.deviceStatus.audioPlaying, false);
  assert.ok(h.calls.filter((c) => c.cmd === 'get_status').length >= 2);
});

test('v0.7.1.2 — audioPlaying=false initial avant démarrage confirmé ne clôture pas une lecture en attente', async () => {
  const h = createHarness({
    onGetStatus: async () => ({
      ok: true,
      data: { state: 'READY', audioPlaying: false },
    }),
  });

  await h.ctrl.speak();
  assert.equal(h.state.ttsDemo.phase, 'waiting');

  // Un status_changed(audioPlaying: false) avant démarrage ne doit PAS passer à done
  h.ctrl.handleEvent('status_changed', { audioPlaying: false });
  assert.equal(h.state.ttsDemo.phase, 'waiting');

  // Premier get_status(audioPlaying: false) ne doit PAS passer à done
  await delay(75);
  assert.equal(h.state.ttsDemo.phase, 'waiting');

  // Après startTimeoutMs -> état indéterminé (jamais fausse réussite done)
  await delay(180);
  assert.equal(h.state.ttsDemo.phase, 'uncertain');
  assert.ok(h.state.ttsDemo.error.length > 0);
});

test('v0.7.1.2 — Panne de transport ou champ audioPlaying absent sort en état indéterminé sans fausse réussite', async () => {
  const h = createHarness({
    onGetStatus: async () => {
      throw new Error('Timeout USB');
    },
  });

  await h.ctrl.speak();
  h.ctrl.handleEvent('audio_started', {});
  assert.equal(h.state.ttsDemo.phase, 'speaking');

  await delay(160);
  assert.equal(h.state.ttsDemo.phase, 'uncertain');
  assert.ok(h.state.ttsDemo.error.includes('STOP'));
  assert.equal(h.ctrl.hasActiveAttempt(), false);
});

test('v0.7.1.2 — audio_finished ambigu juste après un STOP vérifie get_status avant de clore une nouvelle lecture', async () => {
  const h = createHarness({
    onGetStatus: async () => ({
      ok: true,
      data: { state: 'SPEAKING', audioPlaying: true },
    }),
  });

  await h.ctrl.stop();
  await h.ctrl.speak();
  assert.equal(h.state.ttsDemo.phase, 'waiting');

  // Un audio_finished tardif de l'essai précédent arrive avant audio_started du nouvel essai
  h.ctrl.handleEvent('audio_finished', {});
  await delay(25);

  // get_status confirme audioPlaying=true -> le nouvel essai reste en speaking !
  assert.equal(h.state.ttsDemo.phase, 'speaking');
  h.ctrl.cleanup({ reason: 'test_end' });
});
