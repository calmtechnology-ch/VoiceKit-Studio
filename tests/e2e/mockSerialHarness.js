/**
 * Harnais Web Serial isolé pour les tests automatisés Playwright uniquement.
 * Injecté via page.addInitScript() — jamais chargé dans l'application distribuée.
 *
 * Reproduit fidèlement le protocole NDJSON v1 du firmware VoiceKit-Studio (CoreS3).
 */

export function createMockSerialInitScript(options = {}) {
  return (opts) => {
    const defaultConfig = {
      schemaVersion: 1,
      profileName: 'Oscar',
      assistantName: 'Oscar',
      role: 'Assistant personnel francophone',
      provider: 'gemini',
      language: 'fr-FR',
      voice: 'Kore',
      style: 'natural',
      tone: 'warm',
      accent: '',
      responseLength: 'short',
      volume: 60,
      muted: false,
      interaction: 'ptt',
      systemPrompt: "Tu t'appelles Oscar. Tu es sympathique et concis.",
      mic: {
        speechThresholdFloorRms: 380,
        minSpeechDurationMs: 250,
        minCaptureDurationMs: 350,
        minConsecutiveSpeechMs: 120,
        maxRecordDurationMs: 15000,
        silenceValidationMs: 1200,
      },
    };

    const config = {
      active: JSON.parse(JSON.stringify(opts.activeConfig || defaultConfig)),
      saved: JSON.parse(JSON.stringify(opts.savedConfig || opts.activeConfig || defaultConfig)),
      deviceInfo: Object.assign(
        {
          firmware: 'VoiceKit-Studio',
          version: '0.4.0',
          voiceKitVersion: '0.6.7.2',
          board: 'M5Stack-CoreS3',
          buildVariant: 'generic',
          deviceId: 'cores3-test0001',
          protocolVersion: 1,
          schemaVersion: 1,
          hasSaved: true,
          setupRequired: false,
        },
        opts.deviceInfo || {}
      ),
      capabilities: Object.assign(
        {
          supportsProvisioning: true,
          supportsWifiScan: true,
          supportsProviderTest: true,
          supportsCredentialReset: true,
          supportsSpeakingRate: false,
          supportsHardwareMicGain: false,
          supportsCustomActions: false,
          conversationPromptRequiresReboot: true,
          maxSystemPromptLength: 1500,
          interactionModes: ['ptt'],
          providers: {
            gemini: { available: true, model: 'models/gemini-2.5-flash-native-audio-latest' },
            openai: { available: true, model: 'gpt-realtime-2.1-mini' },
          },
        },
        opts.capabilities || {}
      ),
      setupStatus: Object.assign(
        {
          wifiConfigured: true,
          wifiConnected: true,
          wifiSsid: 'Maison-24G',
          geminiKeyAvailable: true,
          openaiKeyAvailable: true,
          usbSetupAuthorized: true,
        },
        opts.setupStatus || {}
      ),
      deviceStatus: Object.assign(
        {
          state: 'READY',
          wifiConnected: true,
          wifiConfigured: true,
          wifiSsid: 'Maison-24G',
          rssiDbm: -52,
          provider: (opts.activeConfig && opts.activeConfig.provider) || 'gemini',
          voice: (opts.activeConfig && opts.activeConfig.voice) || 'Kore',
          model: 'models/gemini-2.5-flash-native-audio-latest',
          sessionState: 'CONNECTED',
          geminiKeyAvailable: true,
          openaiKeyAvailable: true,
          audioPlaying: false,
          micLevelRms: 0,
          lastError: '',
        },
        opts.deviceStatus || {}
      ),
      commandDelays: opts.commandDelays || {},
      failCommands: opts.failCommands || {},
      autoVoiceTransitions: opts.autoVoiceTransitions !== false,
    };

    const voicesCatalog = {
      gemini: [
        { id: 'Aoede', gender: 'feminine', description: 'Voix féminine fluide et expressive', provider: 'gemini' },
        { id: 'Kore', gender: 'feminine', description: 'Voix féminine claire et chaleureuse', provider: 'gemini' },
        { id: 'Leda', gender: 'feminine', description: 'Voix féminine douce et posée', provider: 'gemini' },
        { id: 'Puck', gender: 'masculine', description: 'Voix masculine vive et dynamique', provider: 'gemini' },
        { id: 'Zephyr', gender: 'neutral', description: 'Voix neutre légère et équilibrée', provider: 'gemini' },
      ],
      openai: [
        { id: 'alloy', gender: 'neutral', description: 'Voix neutre polyvalente et équilibrée', provider: 'openai' },
        { id: 'ash', gender: 'masculine', description: 'Voix masculine chaleureuse et claire', provider: 'openai' },
        { id: 'coral', gender: 'feminine', description: 'Voix féminine naturelle et engageante', provider: 'openai' },
        { id: 'sage', gender: 'feminine', description: 'Voix féminine posée et pédagogique', provider: 'openai' },
      ],
    };

    const commandsReceived = [];
    const disconnectListeners = new Set();
    let streamController = null;
    let portOpen = false;
    let rxBuffer = '';
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    function enqueueJson(obj) {
      if (!streamController || !portOpen) return;
      try {
        streamController.enqueue(encoder.encode(`\n${JSON.stringify(obj)}\n`));
      } catch {
        // Stream already closed/errored
      }
    }

    function emitEvent(ev, data = {}) {
      enqueueJson({
        v: 1,
        ev,
        ts: Date.now(),
        data,
      });
    }

    function sendOk(id, cmd, data) {
      enqueueJson({
        v: 1,
        id,
        ok: true,
        cmd,
        data,
      });
    }

    function sendError(id, cmd, error, message) {
      enqueueJson({
        v: 1,
        id,
        ok: false,
        cmd,
        error,
        message,
      });
    }

    function handleCommand(req) {
      const { id, cmd, data } = req;
      commandsReceived.push({ id, cmd, data, ts: Date.now() });

      const delayMs = Number(config.commandDelays[cmd] || 0);
      const execute = () => {
        if (!portOpen) return;
        const failSpec = config.failCommands[cmd];
        if (failSpec) {
          if (failSpec.once) {
            delete config.failCommands[cmd];
          }
          sendError(id, cmd, failSpec.error || 'COMMAND_FAILED', failSpec.message || `Échec simulé de ${cmd}`);
          return;
        }

        switch (cmd) {
          case 'hello':
            sendOk(id, 'hello', config.deviceInfo);
            return;

          case 'get_capabilities':
            sendOk(id, 'get_capabilities', config.capabilities);
            return;

          case 'get_status':
            sendOk(id, 'get_status', config.deviceStatus);
            return;

          case 'get_config':
            sendOk(id, 'get_config', {
              active: config.active,
              saved: config.saved,
              hasSaved: true,
              modifiedSinceSave: false,
              effectivePrompt: config.active.systemPrompt,
            });
            return;

          case 'get_voices':
            sendOk(id, 'get_voices', { voices: voicesCatalog });
            return;

          case 'get_diagnostics':
            sendOk(id, 'get_diagnostics', {
              uptimeMs: 42000,
              freeHeapBytes: 184320,
              freePsramBytes: 7200000,
              wifiRssiDbm: config.deviceStatus.rssiDbm,
              state: config.deviceStatus.state,
            });
            return;

          case 'get_setup_status':
            sendOk(id, 'get_setup_status', config.setupStatus);
            return;

          case 'apply_config': {
            const patch = data || {};
            Object.assign(config.active, patch);
            if (patch.provider) config.deviceStatus.provider = patch.provider;
            if (patch.voice) config.deviceStatus.voice = patch.voice;
            sendOk(id, 'apply_config', {
              accepted: true,
              async: false,
              mode: 'ram',
              promptRequiresReboot: Boolean(patch.systemPrompt !== undefined),
              active: config.active,
            });
            emitEvent('config_applied', {
              provider: config.active.provider,
              voice: config.active.voice,
              language: config.active.language,
              confirmed: true,
            });
            return;
          }

          case 'save_config': {
            const next = data || config.active;
            config.active = Object.assign({}, config.active, next);
            config.saved = JSON.parse(JSON.stringify(config.active));
            sendOk(id, 'save_config', {
              persisted: true,
              bytes: JSON.stringify(config.saved).length,
              async: false,
              promptRequiresReboot: false,
              saved: config.saved,
            });
            emitEvent('config_saved', {
              profileName: config.saved.profileName,
              bytes: JSON.stringify(config.saved).length,
            });
            return;
          }

          case 'start_capture': {
            sendOk(id, 'start_capture', { capturing: true });
            if (config.autoVoiceTransitions) {
              config.deviceStatus.state = 'LISTENING';
              config.deviceStatus.audioPlaying = false;
              emitEvent('capture_started', { state: 'LISTENING' });
              emitEvent('status_changed', { ...config.deviceStatus });
            }
            return;
          }

          case 'finish_capture': {
            sendOk(id, 'finish_capture', { processing: true });
            if (config.autoVoiceTransitions) {
              config.deviceStatus.state = 'PROCESSING';
              emitEvent('capture_finished', { state: 'PROCESSING' });
              emitEvent('status_changed', { ...config.deviceStatus });
            }
            return;
          }

          case 'stop': {
            config.deviceStatus.state = 'READY';
            config.deviceStatus.audioPlaying = false;
            sendOk(id, 'stop', { stopped: true });
            emitEvent('audio_finished', { state: 'READY' });
            emitEvent('status_changed', { ...config.deviceStatus });
            return;
          }

          case 'test_voice': {
            sendOk(id, 'test_voice', { started: true });
            config.deviceStatus.state = 'SPEAKING';
            config.deviceStatus.audioPlaying = true;
            emitEvent('audio_started', { state: 'SPEAKING' });
            emitEvent('status_changed', { ...config.deviceStatus });
            setTimeout(() => {
              if (!portOpen) return;
              config.deviceStatus.state = 'READY';
              config.deviceStatus.audioPlaying = false;
              emitEvent('audio_finished', { state: 'READY' });
              emitEvent('status_changed', { ...config.deviceStatus });
            }, 120);
            return;
          }

          case 'scan_wifi': {
            sendOk(id, 'scan_wifi', { started: true });
            setTimeout(() => {
              emitEvent('wifi_scan_result', {
                ok: true,
                networks: [
                  { ssid: 'Box_W7-096603', rssi: -48, open: false },
                  { ssid: 'Maison-24G', rssi: -52, open: false },
                  { ssid: 'Bureau-WiFi', rssi: -64, open: false },
                ],
              });
            }, 40);
            return;
          }

          case 'configure_wifi': {
            const ssid = String(data?.ssid || '').trim();
            sendOk(id, 'configure_wifi', { started: true });
            setTimeout(() => {
              if (!portOpen) return;
              config.setupStatus.wifiConfigured = true;
              config.setupStatus.wifiConnected = true;
              config.setupStatus.wifiSsid = ssid;
              config.deviceStatus.wifiConfigured = true;
              config.deviceStatus.wifiConnected = true;
              config.deviceStatus.wifiSsid = ssid;
              config.deviceStatus.rssiDbm = -50;
              emitEvent('wifi_test_result', { ok: true, ssid });
              emitEvent('wifi_changed', { connected: true, rssiDbm: -50 });
            }, 40);
            return;
          }

          case 'configure_provider': {
            const prov = String(data?.provider || '').toLowerCase();
            sendOk(id, 'configure_provider', { started: true });
            setTimeout(() => {
              if (!portOpen) return;
              if (prov === 'gemini') {
                config.setupStatus.geminiKeyAvailable = true;
                config.deviceStatus.geminiKeyAvailable = true;
                if (config.capabilities.providers?.gemini) {
                  config.capabilities.providers.gemini.available = true;
                }
              } else if (prov === 'openai') {
                config.setupStatus.openaiKeyAvailable = true;
                config.deviceStatus.openaiKeyAvailable = true;
                if (config.capabilities.providers?.openai) {
                  config.capabilities.providers.openai.available = true;
                }
              }
              emitEvent('provider_test_result', { ok: true, provider: prov });
            }, 40);
            return;
          }

          default:
            sendOk(id, cmd, {});
        }
      };

      if (delayMs > 0) {
        setTimeout(execute, delayMs);
      } else {
        setTimeout(execute, 5);
      }
    }

    function createFakePort() {
      let readable = null;
      let writable = null;

      return {
        async open() {
          portOpen = true;
          rxBuffer = '';
          readable = new ReadableStream({
            start(controller) {
              streamController = controller;
            },
            cancel() {
              portOpen = false;
            },
          });
          writable = new WritableStream({
            write(chunk) {
              rxBuffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
              let nl = rxBuffer.indexOf('\n');
              while (nl >= 0) {
                const line = rxBuffer.slice(0, nl).trim();
                rxBuffer = rxBuffer.slice(nl + 1);
                if (line.startsWith('{')) {
                  try {
                    const req = JSON.parse(line);
                    handleCommand(req);
                  } catch {
                    // ignore
                  }
                }
                nl = rxBuffer.indexOf('\n');
              }
            },
          });
        },
        get readable() {
          return readable;
        },
        get writable() {
          return writable;
        },
        async close() {
          portOpen = false;
          if (streamController) {
            try {
              streamController.close();
            } catch {
              // ignore
            }
            streamController = null;
          }
        },
      };
    }

    let currentPort = null;

    const fakeSerial = {
      async requestPort() {
        currentPort = createFakePort();
        return currentPort;
      },
      async getPorts() {
        return currentPort ? [currentPort] : [];
      },
      addEventListener(type, fn) {
        if (type === 'disconnect') disconnectListeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'disconnect') disconnectListeners.delete(fn);
      },
    };

    Object.defineProperty(navigator, 'serial', {
      value: fakeSerial,
      configurable: true,
    });

    window.__vkTestHarness = {
      emitEvent,
      setDeviceStatus(patch) {
        Object.assign(config.deviceStatus, patch);
      },
      setFailCommand(cmd, spec) {
        if (!spec) {
          delete config.failCommands[cmd];
        } else {
          config.failCommands[cmd] = spec;
        }
      },
      simulateUnplug() {
        const err = new DOMException('The device has been lost.', 'NetworkError');
        if (streamController) {
          try {
            streamController.error(err);
          } catch {
            // ignore
          }
          streamController = null;
        }
        portOpen = false;
        for (const fn of disconnectListeners) {
          try {
            fn({ target: currentPort, port: currentPort });
          } catch {
            // ignore
          }
        }
      },
      getCommands: () => commandsReceived.slice(),
      getStateSnapshot: () => ({
        portOpen,
        active: config.active,
        saved: config.saved,
        deviceStatus: config.deviceStatus,
      }),
    };
  };
}
