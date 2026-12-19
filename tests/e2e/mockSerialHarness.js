/**
 * Harnais Web Serial isolé pour les tests automatisés Playwright uniquement.
 * Injecté via page.addInitScript() — jamais chargé dans l'application distribuée.
 *
 * Reproduit fidèlement le protocole NDJSON v1 du firmware VoiceKit-Studio (CoreS3)
 * et supporte les scénarios v0.5.2 :
 * - getPorts(), requestPort(), getInfo()
 * - événements connect / disconnect
 * - plusieurs appareils / ports simultanés
 * - ports occupés, annulation utilisateur, réponses tardives, débranchements en cours de connexion
 */

export function createMockSerialInitScript() {
  return (opts = {}) => {
    const baseDefaultConfig = {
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
        { id: 'ballad', gender: 'neutral', description: 'Voix neutre mélodieuse et expressive', provider: 'openai' },
        { id: 'coral', gender: 'feminine', description: 'Voix féminine naturelle et engageante', provider: 'openai' },
        { id: 'echo', gender: 'masculine', description: 'Voix masculine douce et calme', provider: 'openai' },
        { id: 'sage', gender: 'feminine', description: 'Voix féminine posée et pédagogique', provider: 'openai' },
      ],
    };

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    function createVirtualDevice(spec = {}) {
      const activeCfg = JSON.parse(JSON.stringify(spec.activeConfig || baseDefaultConfig));
      const savedCfg = JSON.parse(JSON.stringify(spec.savedConfig || spec.activeConfig || baseDefaultConfig));
      const cfg = {
        active: activeCfg,
        saved: savedCfg,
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
          spec.deviceInfo || {}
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
          spec.capabilities || {}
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
          spec.setupStatus || {}
        ),
        deviceStatus: Object.assign(
          {
            state: 'READY',
            wifiConnected: true,
            wifiConfigured: true,
            wifiSsid: 'Maison-24G',
            rssiDbm: -52,
            provider: activeCfg.provider || 'gemini',
            voice: activeCfg.voice || 'Kore',
            model:
              activeCfg.provider === 'openai'
                ? 'gpt-realtime-2.1-mini'
                : 'models/gemini-2.5-flash-native-audio-latest',
            sessionState: 'CONNECTED',
            geminiKeyAvailable: true,
            openaiKeyAvailable: true,
            audioPlaying: false,
            micLevelRms: 0,
            lastError: '',
          },
          spec.deviceStatus || {}
        ),
        usbInfo: Object.assign({ usbVendorId: 0x303a, usbProductId: 0x1001 }, spec.usbInfo || {}),
        busy: Boolean(spec.busy),
        silent: Boolean(spec.silent),
        openDelayMs: Number(spec.openDelayMs || 0),
        commandDelays: Object.assign({}, spec.commandDelays || {}),
        failCommands: Object.assign({}, spec.failCommands || {}),
        autoVoiceTransitions: spec.autoVoiceTransitions !== false,
        testVoiceBehavior: spec.testVoiceBehavior || 'normal',
        profileReconnectDelayMs: Number(spec.profileReconnectDelayMs || 0),
        profileReconnectNeverReady: Boolean(spec.profileReconnectNeverReady),
        staleReadyBeforeConnectingMs: Number(spec.staleReadyBeforeConnectingMs || 0),
      };

      const commands = [];
      const playedUtterances = [];
      let reconnecting = false;
      let reconnectTimer = null;
      let staleReadyTimer = null;
      let streamController = null;
      let portOpen = false;
      let activeApp = {
        id: spec.activeApplication?.id || 'personal-assistant',
        type: spec.activeApplication?.type || 'assistant',
        version: spec.activeApplication?.version || '1.0.0',
        preview: Boolean(spec.activeApplication?.preview),
        persistedId: spec.activeApplication?.persistedId || 'personal-assistant',
        state: 'RUNNING',
      };
      let pendingTransfer = null;
      let openCount = 0;
      let closeCount = 0;
      let rxBuffer = '';
      let readable = null;
      let writable = null;

      function enqueueJson(obj) {
        if (!streamController || !portOpen) return;
        try {
          streamController.enqueue(encoder.encode(`\n${JSON.stringify(obj)}\n`));
        } catch {
          // ignore
        }
      }

      function emitEvent(ev, data = {}) {
        enqueueJson({ v: 1, ev, ts: Date.now(), data });
      }

      function sendOk(id, cmd, data) {
        enqueueJson({ v: 1, id, ok: true, cmd, data });
      }

      function sendError(id, cmd, error, message) {
        enqueueJson({ v: 1, id, ok: false, cmd, error, message });
      }

      function handleCommand(req) {
        const { id, cmd, data } = req;
        commands.push({ id, cmd, data, ts: Date.now() });

        if (cfg.silent) return;

        const delayMs = Number(cfg.commandDelays[cmd] || 0);
        const execute = () => {
          if (!portOpen) return;
          const failSpec = cfg.failCommands[cmd];
          if (failSpec) {
            if (failSpec.once) {
              delete cfg.failCommands[cmd];
            } else if (typeof failSpec.remaining === 'number') {
              failSpec.remaining -= 1;
              if (failSpec.remaining <= 0) delete cfg.failCommands[cmd];
            }
            if (failSpec.dropResponse) {
              return;
            }
            sendError(id, cmd, failSpec.error || 'COMMAND_FAILED', failSpec.message || `Échec simulé de ${cmd}`);
            return;
          }

          switch (cmd) {
            case 'hello':
              sendOk(id, 'hello', cfg.deviceInfo);
              return;
            case 'get_capabilities':
              sendOk(id, 'get_capabilities', cfg.capabilities);
              return;
            case 'get_status':
              sendOk(id, 'get_status', cfg.deviceStatus);
              return;
            case 'get_config':
              sendOk(id, 'get_config', {
                active: cfg.active,
                saved: cfg.saved,
                hasSaved: true,
                modifiedSinceSave: false,
                effectivePrompt: cfg.active.systemPrompt,
              });
              return;
            case 'get_voices':
              sendOk(id, 'get_voices', {
                voices: spec.voicesCatalog !== undefined ? spec.voicesCatalog : voicesCatalog,
              });
              return;
            case 'get_diagnostics':
              sendOk(id, 'get_diagnostics', {
                uptimeMs: 42000,
                freeHeapBytes: 184320,
                freePsramBytes: 7200000,
                wifiRssiDbm: cfg.deviceStatus.rssiDbm,
                state: cfg.deviceStatus.state,
              });
              return;
            case 'get_setup_status':
              sendOk(id, 'get_setup_status', cfg.setupStatus);
              return;
            case 'apply_config': {
              const patch = data || {};
              const prevProvider = cfg.active.provider;
              const prevVoice = cfg.active.voice;
              const prevLanguage = cfg.active.language;
              Object.assign(cfg.active, patch);
              if (patch.provider) cfg.deviceStatus.provider = patch.provider;
              if (patch.voice) cfg.deviceStatus.voice = patch.voice;
              if (patch.language) cfg.deviceStatus.language = patch.language;
              if (patch.volume !== undefined) cfg.deviceStatus.volume = patch.volume;
              if (patch.muted !== undefined) cfg.deviceStatus.muted = patch.muted;

              const profileChanged =
                (patch.provider !== undefined && patch.provider !== prevProvider) ||
                (patch.voice !== undefined && patch.voice !== prevVoice) ||
                (patch.language !== undefined && patch.language !== prevLanguage);

              if (profileChanged && (cfg.profileReconnectDelayMs > 0 || cfg.profileReconnectNeverReady)) {
                if (reconnectTimer) clearTimeout(reconnectTimer);
                if (staleReadyTimer) clearTimeout(staleReadyTimer);
                reconnecting = true;

                const enterConnecting = () => {
                  if (!portOpen) return;
                  cfg.deviceStatus.state = 'AI_CONNECTING';
                  cfg.deviceStatus.sessionState = 'CONNEXION_SERVICE';
                  emitEvent('session_changed', {
                    provider: cfg.active.provider,
                    model: cfg.deviceStatus.model,
                    sessionState: 'CONNEXION_SERVICE',
                    ready: false,
                  });
                  emitEvent('status_changed', { ...cfg.deviceStatus });
                };

                if (cfg.staleReadyBeforeConnectingMs > 0) {
                  // Garde brièvement l'ancien état READY avant de basculer en AI_CONNECTING
                  staleReadyTimer = setTimeout(enterConnecting, cfg.staleReadyBeforeConnectingMs);
                } else {
                  cfg.deviceStatus.state = 'AI_CONNECTING';
                  cfg.deviceStatus.sessionState = 'CONNEXION_SERVICE';
                }

                sendOk(id, 'apply_config', {
                  accepted: true,
                  async: true,
                  mode: 'ram',
                  promptRequiresReboot: Boolean(patch.systemPrompt !== undefined),
                  active: cfg.active,
                });

                if (cfg.staleReadyBeforeConnectingMs <= 0) {
                  emitEvent('status_changed', { ...cfg.deviceStatus });
                }

                if (!cfg.profileReconnectNeverReady) {
                  const totalDelay = cfg.profileReconnectDelayMs + Math.max(0, cfg.staleReadyBeforeConnectingMs);
                  reconnectTimer = setTimeout(() => {
                    reconnectTimer = null;
                    if (!portOpen) return;
                    reconnecting = false;
                    cfg.deviceStatus.state = 'READY';
                    cfg.deviceStatus.sessionState = 'PRET';
                    emitEvent('config_applied', {
                      provider: cfg.active.provider,
                      voice: cfg.active.voice,
                      language: cfg.active.language,
                      confirmed: true,
                    });
                    emitEvent('session_changed', {
                      provider: cfg.active.provider,
                      model: cfg.deviceStatus.model,
                      sessionState: 'PRET',
                      ready: true,
                    });
                    emitEvent('status_changed', { ...cfg.deviceStatus });
                  }, totalDelay);
                }
                return;
              }

              sendOk(id, 'apply_config', {
                accepted: true,
                async: false,
                mode: 'ram',
                promptRequiresReboot: Boolean(patch.systemPrompt !== undefined),
                active: cfg.active,
              });
              emitEvent('config_applied', {
                provider: cfg.active.provider,
                voice: cfg.active.voice,
                language: cfg.active.language,
                confirmed: true,
              });
              return;
            }
            case 'save_config': {
              const next = data || cfg.active;
              cfg.active = Object.assign({}, cfg.active, next);
              cfg.saved = JSON.parse(JSON.stringify(cfg.active));
              sendOk(id, 'save_config', {
                persisted: true,
                bytes: JSON.stringify(cfg.saved).length,
                async: false,
                promptRequiresReboot: false,
                saved: cfg.saved,
              });
              emitEvent('config_saved', {
                profileName: cfg.saved.profileName,
                bytes: JSON.stringify(cfg.saved).length,
              });
              return;
            }
            case 'start_capture': {
              sendOk(id, 'start_capture', { capturing: true });
              if (cfg.autoVoiceTransitions) {
                cfg.deviceStatus.state = 'LISTENING';
                cfg.deviceStatus.audioPlaying = false;
                emitEvent('capture_started', { state: 'LISTENING' });
                emitEvent('status_changed', { ...cfg.deviceStatus });
              }
              return;
            }
            case 'finish_capture': {
              sendOk(id, 'finish_capture', { processing: true });
              if (cfg.autoVoiceTransitions) {
                cfg.deviceStatus.state = 'PROCESSING';
                emitEvent('capture_finished', { state: 'PROCESSING' });
                emitEvent('status_changed', { ...cfg.deviceStatus });
              }
              return;
            }
            case 'stop': {
              cfg.deviceStatus.state = 'READY';
              cfg.deviceStatus.audioPlaying = false;
              sendOk(id, 'stop', { stopped: true });
              emitEvent('audio_finished', { state: 'READY' });
              emitEvent('status_changed', { ...cfg.deviceStatus });
              return;
            }
            case 'test_voice': {
              if (!cfg.deviceStatus.wifiConnected) {
                sendError(id, 'test_voice', 'WIFI_DISCONNECTED', 'Wi-Fi non connecté : impossible de tester la voix.');
                return;
              }
              if (reconnecting) {
                sendError(id, 'test_voice', 'RECONNECTING', 'Reconnexion de la session IA en cours, veuillez patienter.');
                return;
              }
              const prov = String(cfg.deviceStatus.provider || cfg.active.provider || '').toLowerCase();
              if (
                (prov === 'openai' && cfg.deviceStatus.openaiKeyAvailable === false) ||
                (prov === 'gemini' && cfg.deviceStatus.geminiKeyAvailable === false)
              ) {
                sendError(id, 'test_voice', 'MISSING_API_KEY', `Clé API manquante pour le fournisseur actif (${prov}).`);
                return;
              }

              playedUtterances.push({
                text: data?.text || '',
                provider: cfg.active.provider,
                voice: cfg.active.voice,
                language: cfg.active.language,
                volume: cfg.active.volume,
                ts: Date.now(),
              });

              const mode = typeof cfg.testVoiceBehavior === 'string'
                ? { type: cfg.testVoiceBehavior }
                : (cfg.testVoiceBehavior || { type: 'normal' });

              if (mode.type === 'events_before_ok') {
                cfg.deviceStatus.state = 'SPEAKING';
                cfg.deviceStatus.audioPlaying = true;
                emitEvent('audio_started', { state: 'SPEAKING' });
                emitEvent('status_changed', { ...cfg.deviceStatus });
                setTimeout(() => {
                  if (!portOpen) return;
                  cfg.deviceStatus.state = 'READY';
                  cfg.deviceStatus.audioPlaying = false;
                  emitEvent('audio_finished', { state: 'READY' });
                  emitEvent('status_changed', { ...cfg.deviceStatus });
                  setTimeout(() => {
                    if (!portOpen) return;
                    sendOk(id, 'test_voice', { accepted: true, async: true });
                  }, mode.okDelayMs ?? 60);
                }, mode.finishDelayMs ?? 40);
                return;
              }

              if (mode.type === 'finish_without_start') {
                sendOk(id, 'test_voice', { accepted: true, async: true });
                setTimeout(() => {
                  if (!portOpen) return;
                  cfg.deviceStatus.state = 'READY';
                  cfg.deviceStatus.audioPlaying = false;
                  emitEvent('audio_finished', { state: 'READY' });
                }, mode.finishDelayMs ?? 50);
                return;
              }

              if (mode.type === 'no_status_after_finish') {
                sendOk(id, 'test_voice', { accepted: true, async: true });
                cfg.deviceStatus.state = 'SPEAKING';
                cfg.deviceStatus.audioPlaying = true;
                emitEvent('audio_started', { state: 'SPEAKING' });
                emitEvent('status_changed', { ...cfg.deviceStatus });
                setTimeout(() => {
                  if (!portOpen) return;
                  // Intentionnel : ne pas envoyer status_changed(audioPlaying: false)
                  emitEvent('audio_finished', { state: 'READY' });
                }, mode.finishDelayMs ?? 80);
                return;
              }

              if (mode.type === 'hang_after_start') {
                sendOk(id, 'test_voice', { accepted: true, async: true });
                cfg.deviceStatus.state = 'SPEAKING';
                cfg.deviceStatus.audioPlaying = true;
                emitEvent('audio_started', { state: 'SPEAKING' });
                emitEvent('status_changed', { ...cfg.deviceStatus });
                return;
              }

              if (mode.type === 'no_start_events') {
                sendOk(id, 'test_voice', { accepted: true, async: true });
                return;
              }

              sendOk(id, 'test_voice', { started: true });
              cfg.deviceStatus.state = 'SPEAKING';
              cfg.deviceStatus.audioPlaying = true;
              emitEvent('audio_started', { state: 'SPEAKING' });
              emitEvent('status_changed', { ...cfg.deviceStatus });
              setTimeout(() => {
                if (!portOpen) return;
                cfg.deviceStatus.state = 'READY';
                cfg.deviceStatus.audioPlaying = false;
                emitEvent('audio_finished', { state: 'READY' });
                emitEvent('status_changed', { ...cfg.deviceStatus });
              }, mode.finishDelayMs ?? 120);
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
                cfg.setupStatus.wifiConfigured = true;
                cfg.setupStatus.wifiConnected = true;
                cfg.setupStatus.wifiSsid = ssid;
                cfg.deviceStatus.wifiConfigured = true;
                cfg.deviceStatus.wifiConnected = true;
                cfg.deviceStatus.wifiSsid = ssid;
                cfg.deviceStatus.rssiDbm = -50;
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
                  cfg.setupStatus.geminiKeyAvailable = true;
                  cfg.deviceStatus.geminiKeyAvailable = true;
                  if (cfg.capabilities.providers?.gemini) cfg.capabilities.providers.gemini.available = true;
                } else if (prov === 'openai') {
                  cfg.setupStatus.openaiKeyAvailable = true;
                  cfg.deviceStatus.openaiKeyAvailable = true;
                  if (cfg.capabilities.providers?.openai) cfg.capabilities.providers.openai.available = true;
                }
                emitEvent('provider_test_result', { ok: true, provider: prov });
              }, 40);
              return;
            }
            case 'get_active_application':
              sendOk(id, 'get_active_application', { ...activeApp });
              return;
            case 'get_applications':
              sendOk(id, 'get_applications', {
                engineVersion: 1,
                schemaVersion: 1,
                activeId: activeApp.id,
                persistedId: activeApp.persistedId,
                preview: activeApp.preview,
                hardwareCapabilities: cfg.capabilities.hardwareCapabilities || ['display', 'touch', 'microphone', 'speaker', 'storage'],
              });
              return;
            case 'preview_application':
            case 'activate_application': {
              const def = data?.definition || data;
              const isPreview = cmd === 'preview_application';
              activeApp = {
                id: def?.id || 'personal-assistant',
                type: def?.type || 'assistant',
                version: def?.version || '1.0.0',
                preview: isPreview,
                persistedId: isPreview ? activeApp.persistedId : (def?.id || 'personal-assistant'),
                state: isPreview ? 'PREVIEW' : 'RUNNING',
              };
              sendOk(id, cmd, { ...activeApp });
              emitEvent('application_changed', { ...activeApp });
              return;
            }
            case 'stop_application':
              activeApp = {
                id: activeApp.persistedId || 'personal-assistant',
                type: activeApp.persistedId === 'interactive-quiz' ? 'quiz' : 'assistant',
                version: '1.0.0',
                preview: false,
                persistedId: activeApp.persistedId || 'personal-assistant',
                state: 'RUNNING',
              };
              sendOk(id, 'stop_application', { ...activeApp });
              emitEvent('application_stopped', { id: activeApp.id });
              emitEvent('application_changed', { ...activeApp });
              return;
            case 'app_transfer_begin':
              pendingTransfer = {
                transferId: data?.transferId,
                mode: data?.mode || 'activate',
                chunks: [],
              };
              sendOk(id, 'app_transfer_begin', { accepted: true, transferId: data?.transferId });
              return;
            case 'app_transfer_chunk':
              if (pendingTransfer && pendingTransfer.transferId === data?.transferId) {
                pendingTransfer.chunks.push(String(data?.chunk || ''));
                sendOk(id, 'app_transfer_chunk', {
                  transferId: data?.transferId,
                  index: data?.index,
                  receivedBytes: pendingTransfer.chunks.join('').length,
                });
              } else {
                sendError(id, 'app_transfer_chunk', 'TRANSFER_NOT_FOUND', 'Transfer not found');
              }
              return;
            case 'app_transfer_commit': {
              if (!pendingTransfer || pendingTransfer.transferId !== data?.transferId) {
                sendError(id, 'app_transfer_commit', 'TRANSFER_NOT_FOUND', 'Transfer not found');
                return;
              }
              const parsed = JSON.parse(pendingTransfer.chunks.join(''));
              const isPreview = pendingTransfer.mode === 'preview';
              pendingTransfer = null;
              activeApp = {
                id: parsed.id,
                type: parsed.type,
                version: parsed.version,
                preview: isPreview,
                persistedId: isPreview ? activeApp.persistedId : parsed.id,
                state: isPreview ? 'PREVIEW' : 'RUNNING',
              };
              sendOk(id, 'app_transfer_commit', { committed: true, ...activeApp });
              emitEvent('application_changed', { ...activeApp });
              return;
            }
            case 'app_transfer_abort':
              pendingTransfer = null;
              sendOk(id, 'app_transfer_abort', { aborted: true });
              return;
            default:
              sendOk(id, cmd, {});
          }
        };

        setTimeout(execute, delayMs > 0 ? delayMs : 5);
      }

      const port = {
        getInfo() {
          return { ...cfg.usbInfo };
        },
        async open() {
          if (cfg.openDelayMs > 0) {
            await new Promise((r) => setTimeout(r, cfg.openDelayMs));
          }
          if (cfg.busy || portOpen) {
            throw new DOMException('Failed to open serial port.', 'NetworkError');
          }
          portOpen = true;
          openCount += 1;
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
          if (!portOpen) return;
          portOpen = false;
          closeCount += 1;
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

      function dropTransport() {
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
      }

      return {
        cfg,
        port,
        emitEvent,
        dropTransport,
        getCommands: () => commands.slice(),
        getPlayedUtterances: () => playedUtterances.slice(),
        getStats: () => ({
          portOpen,
          openCount,
          closeCount,
          active: cfg.active,
          saved: cfg.saved,
          deviceStatus: cfg.deviceStatus,
        }),
      };
    }

    const connectListeners = new Set();
    const disconnectListeners = new Set();
    const devices = [];
    const authorizedDevices = [];
    let primaryDevice = null;

    // Pré-peupler les appareils déjà autorisés si demandé par le test (v0.5.2)
    if (Array.isArray(opts.authorizedDevices) && opts.authorizedDevices.length > 0) {
      for (const spec of opts.authorizedDevices) {
        const dev = createVirtualDevice(spec);
        devices.push(dev);
        authorizedDevices.push(dev);
      }
      primaryDevice = authorizedDevices[0];
    } else if (opts.preAuthorized) {
      const dev = createVirtualDevice(opts);
      devices.push(dev);
      authorizedDevices.push(dev);
      primaryDevice = dev;
    }

    let requestPortCalls = 0;
    let cancelRequestPort = Boolean(opts.cancelRequestPort);
    let requestPortDelayMs = Number(opts.requestPortDelayMs || 0);
    let nextRequestPortSpec = opts.requestPortDevice || opts;

    const fakeSerial = {
      async requestPort() {
        requestPortCalls += 1;
        if (requestPortDelayMs > 0) {
          await new Promise((r) => setTimeout(r, requestPortDelayMs));
        }
        if (cancelRequestPort) {
          throw new DOMException('No port selected by the user.', 'NotFoundError');
        }
        const dev = createVirtualDevice(nextRequestPortSpec);
        devices.push(dev);
        authorizedDevices.push(dev);
        primaryDevice = dev;
        return dev.port;
      },
      async getPorts() {
        return authorizedDevices.map((d) => d.port);
      },
      addEventListener(type, fn) {
        if (type === 'connect') connectListeners.add(fn);
        if (type === 'disconnect') disconnectListeners.add(fn);
      },
      removeEventListener(type, fn) {
        if (type === 'connect') connectListeners.delete(fn);
        if (type === 'disconnect') disconnectListeners.delete(fn);
      },
    };

    Object.defineProperty(navigator, 'serial', {
      value: fakeSerial,
      configurable: true,
    });

    function getTargetDevice(idx) {
      if (typeof idx === 'number' && devices[idx]) return devices[idx];
      return primaryDevice || devices[devices.length - 1] || null;
    }

    window.__vkTestHarness = {
      emitEvent(ev, data, idx) {
        const dev = getTargetDevice(idx);
        dev?.emitEvent(ev, data);
      },
      setDeviceStatus(patch, idx) {
        const dev = getTargetDevice(idx);
        if (dev) Object.assign(dev.cfg.deviceStatus, patch);
      },
      setFailCommand(cmd, spec, idx) {
        const dev = getTargetDevice(idx);
        if (!dev) return;
        if (!spec) delete dev.cfg.failCommands[cmd];
        else dev.cfg.failCommands[cmd] = spec;
      },
      setCommandDelay(cmd, ms, idx) {
        const dev = getTargetDevice(idx);
        if (!dev) return;
        if (!ms) delete dev.cfg.commandDelays[cmd];
        else dev.cfg.commandDelays[cmd] = Number(ms);
      },
      setTestVoiceBehavior(behavior, idx) {
        const dev = getTargetDevice(idx);
        if (dev) dev.cfg.testVoiceBehavior = behavior || 'normal';
      },
      setProfileReconnectConfig({ delayMs = 0, neverReady = false, staleReadyMs = 0 } = {}, idx) {
        const dev = getTargetDevice(idx);
        if (!dev) return;
        dev.cfg.profileReconnectDelayMs = Number(delayMs || 0);
        dev.cfg.profileReconnectNeverReady = Boolean(neverReady);
        dev.cfg.staleReadyBeforeConnectingMs = Number(staleReadyMs || 0);
      },
      getPlayedUtterances(idx) {
        const dev = getTargetDevice(idx);
        return dev ? dev.getPlayedUtterances() : [];
      },
      setPortBusy(busy, idx) {
        const dev = getTargetDevice(idx);
        if (dev) dev.cfg.busy = Boolean(busy);
      },
      setCancelRequestPort(flag) {
        cancelRequestPort = Boolean(flag);
      },
      setRequestPortDelay(ms) {
        requestPortDelayMs = Number(ms || 0);
      },
      setNextRequestPortDevice(spec) {
        nextRequestPortSpec = spec || opts;
      },
      simulatePlug(spec) {
        const dev = createVirtualDevice(spec || opts);
        devices.push(dev);
        authorizedDevices.push(dev);
        primaryDevice = dev;
        for (const fn of connectListeners) {
          try {
            fn({ target: dev.port, port: dev.port });
          } catch {
            // ignore
          }
        }
        return devices.length - 1;
      },
      simulateUnplug(idx) {
        const dev = getTargetDevice(idx);
        if (!dev) return;
        dev.dropTransport();
        const aIdx = authorizedDevices.indexOf(dev);
        if (aIdx >= 0) authorizedDevices.splice(aIdx, 1);
        for (const fn of disconnectListeners) {
          try {
            fn({ target: dev.port, port: dev.port });
          } catch {
            // ignore
          }
        }
      },
      getCommands(idx) {
        const dev = getTargetDevice(idx);
        return dev ? dev.getCommands() : [];
      },
      getAllCommands() {
        return devices.flatMap((d) => d.getCommands());
      },
      getRequestPortCalls: () => requestPortCalls,
      getListenerCounts: () => ({
        connect: connectListeners.size,
        disconnect: disconnectListeners.size,
      }),
      getStateSnapshot(idx) {
        const dev = getTargetDevice(idx);
        return dev ? dev.getStats() : null;
      },
    };
  };
}
