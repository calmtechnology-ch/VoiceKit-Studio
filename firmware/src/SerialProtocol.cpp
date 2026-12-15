#include "SerialProtocol.h"
#include <esp_system.h>
#include "InteractiveDemoController.h"
#include "ProfileManager.h"
#include "Version.h"

namespace vkstudio {

namespace {

String buildDeviceId() {
  uint64_t mac = ESP.getEfuseMac();
  char buf[20];
  snprintf(buf, sizeof(buf), "cores3-%04x%08x",
           static_cast<unsigned int>((mac >> 32) & 0xFFFF),
           static_cast<unsigned int>(mac & 0xFFFFFFFF));
  return String(buf);
}

}  // namespace

void SerialProtocol::begin(ConfigManager* configManager,
                           VoiceController* voiceController,
                           Diagnostics* diagnostics,
                           CredentialsManager* credentialsManager,
                           SetupManager* setupManager,
                           ApplicationManager* appManager,
                           InteractiveDemoController* demoController) {
  configManager_ = configManager;
  voiceController_ = voiceController;
  diagnostics_ = diagnostics;
  credentialsManager_ = credentialsManager;
  setupManager_ = setupManager;
  appManager_ = appManager;
  demoController_ = demoController;
  rxBuffer_.reserve(512);
  discardUntilNewline_ = false;
}

void SerialProtocol::poll() {
  // Traitement borné par cycle pour ne jamais bloquer voice.update()
  size_t processedBytes = 0;
  constexpr size_t kMaxBytesPerPoll = 1024;

  while (Serial.available() > 0 && processedBytes < kMaxBytesPerPoll) {
    int c = Serial.read();
    if (c < 0) break;
    processedBytes++;

    if (c == '\r') continue;

    if (c == '\n') {
      if (discardUntilNewline_) {
        discardUntilNewline_ = false;
        rxBuffer_ = "";
        sendError(0, "unknown", "LINE_TOO_LONG", "Trame NDJSON depassant la limite de 4096 octets.");
      } else if (rxBuffer_.length() > 0) {
        processLine(rxBuffer_);
        rxBuffer_ = "";
      }
      continue;
    }

    if (discardUntilNewline_) continue;

    if (rxBuffer_.length() < kMaxSerialLineLength) {
      rxBuffer_ += static_cast<char>(c);
    } else {
      discardUntilNewline_ = true;
      rxBuffer_ = "";
    }
  }
}

void SerialProtocol::sendJson(const JsonDocument& doc) {
  String out;
  serializeJson(doc, out);
  // Préfixe '\n' pour isoler proprement la trame NDJSON des éventuels logs texte de VoiceKit
  Serial.write('\n');
  Serial.println(out);
}

void SerialProtocol::sendOk(uint32_t id,
                            const char* cmd,
                            std::function<void(JsonObject)> fillData) {
  JsonDocument resp;
  resp["v"] = kProtocolVersion;
  resp["id"] = id;
  resp["ok"] = true;
  resp["cmd"] = cmd ? cmd : "";
  if (fillData) {
    JsonObject data = resp["data"].to<JsonObject>();
    fillData(data);
  }
  sendJson(resp);
}

void SerialProtocol::sendError(uint32_t id,
                               const char* cmd,
                               const char* errorCode,
                               const String& message) {
  JsonDocument resp;
  resp["v"] = kProtocolVersion;
  resp["id"] = id;
  resp["ok"] = false;
  resp["cmd"] = cmd ? cmd : "unknown";
  resp["error"] = errorCode ? errorCode : "UNKNOWN_ERROR";
  resp["message"] = message;
  sendJson(resp);
}

void SerialProtocol::emitEvent(const char* eventName,
                               std::function<void(JsonObject)> fillData) {
  JsonDocument ev;
  ev["v"] = kProtocolVersion;
  ev["ev"] = eventName ? eventName : "event";
  ev["ts"] = millis();
  JsonObject data = ev["data"].to<JsonObject>();
  if (fillData) {
    fillData(data);
  }
  sendJson(ev);
}

void SerialProtocol::processLine(const String& line) {
  String trimmed = line;
  trimmed.trim();
  if (trimmed.isEmpty() || trimmed[0] != '{') return;

  JsonDocument req;
  DeserializationError err = deserializeJson(req, trimmed);
  if (err || !req.is<JsonObject>()) {
    sendError(0, "unknown", "INVALID_JSON", String("JSON invalide : ") + err.c_str());
    return;
  }

  const uint32_t id = req["id"] | 0;
  const int protoVersion = req["v"] | 0;
  const char* cmd = req["cmd"] | "";

  if (protoVersion != kProtocolVersion) {
    sendError(id, cmd, "UNSUPPORTED_VERSION", "Version de protocole non supportee (v=1 attendu).");
    return;
  }

  // STOP : priorité immédiate
  if (strcmp(cmd, "stop") == 0) {
    voiceController_->triggerStop();
    if (demoController_) demoController_->handleStop();
    if (appManager_) appManager_->handleStop();
    sendOk(id, "stop", [](JsonObject d) { d["stopped"] = true; });
    return;
  }

  if (strcmp(cmd, "hello") == 0) {
    sendOk(id, "hello", [this](JsonObject d) {
      d["firmware"] = kFirmwareName;
      d["version"] = kFirmwareVersion;
      d["voiceKitVersion"] = kVoiceKitExpectedVersion;
      d["board"] = kBoardName;
      d["buildVariant"] = kFirmwareBuildVariant;
      d["deviceId"] = buildDeviceId();
      d["protocolVersion"] = kProtocolVersion;
      d["schemaVersion"] = kConfigSchemaVersion;
      d["applicationEngineVersion"] = kApplicationEngineVersion;
      d["activeAppId"] = appManager_ ? appManager_->activeAppId() : "personal-assistant";
      d["hasSaved"] = configManager_->hasSavedConfig();
      d["setupRequired"] = setupManager_ ? setupManager_->isSetupRequired() : false;
    });
    return;
  }

  if (strcmp(cmd, "get_capabilities") == 0) {
    sendOk(id, "get_capabilities", [this](JsonObject d) {
      voiceController_->writeCapabilitiesJson(d);
      d["supportsDisplayLanguage"] = true;
      if (appManager_) {
        JsonArray hwCaps = d["hardwareCapabilities"].to<JsonArray>();
        appManager_->hardwareCapabilities().writeToJson(hwCaps);
      }
    });
    return;
  }

  // Allow translating setup and USB consent screens before credentials exist.
  // This command neither authorizes an action nor writes to NVS.
  if (strcmp(cmd, "set_display_language") == 0) {
    const char* lang = req["data"]["language"] | "";
    if (strcmp(lang, "en") != 0 && strcmp(lang, "fr") != 0) {
      sendError(id, cmd, "INVALID_LANGUAGE", "Expected en or fr.");
      return;
    }
    displayOverride_ = strcmp(lang, "en") == 0 ? 1 : 0;
    sendOk(id, cmd, [this](JsonObject d) { d["language"] = useEnglishDisplay() ? "en" : "fr"; });
    return;
  }

  if (strcmp(cmd, "get_status") == 0) {
    sendOk(id, "get_status", [this](JsonObject d) {
      voiceController_->writeStatusJson(d, configManager_->getActiveConfig());
    });
    return;
  }

  if (strcmp(cmd, "get_config") == 0) {
    sendOk(id, "get_config", [this](JsonObject d) {
      JsonObject active = d["active"].to<JsonObject>();
      ProfileManager::writeToJson(configManager_->getActiveConfig(), active);
      d["hasSaved"] = configManager_->hasSavedConfig();
      d["modifiedSinceSave"] = configManager_->isModifiedSinceSave();
      d["effectivePrompt"] = ProfileManager::buildEffectiveSystemPrompt(configManager_->getActiveConfig());
      if (configManager_->hasSavedConfig()) {
        JsonObject saved = d["saved"].to<JsonObject>();
        ProfileManager::writeToJson(configManager_->getSavedConfig(), saved);
      } else {
        d["saved"] = nullptr;
      }
    });
    return;
  }

  if (strcmp(cmd, "apply_config") == 0) {
    if (!req["data"].is<JsonObjectConst>()) {
      sendError(id, "apply_config", "INVALID_CONFIG", "Objet 'data' manquant.");
      return;
    }

    StudioConfig nextCfg;
    String errCode, errMsg;
    if (!ProfileManager::applyJsonPatch(req["data"].as<JsonObjectConst>(),
                                        configManager_->getActiveConfig(),
                                        nextCfg,
                                        errCode,
                                        errMsg)) {
      sendError(id, "apply_config", errCode.c_str(), errMsg);
      return;
    }

    bool asyncReconnect = false;
    bool promptNeedsReboot = false;
    if (!voiceController_->applyConfig(configManager_->getActiveConfig(),
                                       nextCfg,
                                       asyncReconnect,
                                       promptNeedsReboot,
                                       errCode,
                                       errMsg)) {
      sendError(id, "apply_config", errCode.c_str(), errMsg);
      return;
    }

    configManager_->setActiveConfig(voiceController_->getActiveConfig());
    displayOverride_ = -1;
    sendOk(id, "apply_config", [this, asyncReconnect, promptNeedsReboot](JsonObject d) {
      d["accepted"] = true;
      d["async"] = asyncReconnect;
      d["mode"] = "ram";
      d["promptRequiresReboot"] = promptNeedsReboot;
      d["effectivePrompt"] = ProfileManager::buildEffectiveSystemPrompt(configManager_->getActiveConfig());
      JsonObject active = d["active"].to<JsonObject>();
      ProfileManager::writeToJson(configManager_->getActiveConfig(), active);
    });

    if (!asyncReconnect) {
      emitEvent("config_applied", [this](JsonObject d) {
        d["provider"] = configManager_->getActiveConfig().provider;
        d["voice"] = configManager_->getActiveConfig().voice;
        d["language"] = configManager_->getActiveConfig().language;
        d["confirmed"] = true;
      });
    }
    return;
  }

  if (strcmp(cmd, "save_config") == 0) {
    StudioConfig prevCfg = configManager_->getActiveConfig();
    bool asyncReconnect = false;
    bool promptNeedsReboot = false;
    String errCode, errMsg;

    if (req["data"].is<JsonObjectConst>()) {
      StudioConfig nextCfg;
      if (!ProfileManager::applyJsonPatch(req["data"].as<JsonObjectConst>(),
                                          prevCfg,
                                          nextCfg,
                                          errCode,
                                          errMsg)) {
        sendError(id, "save_config", errCode.c_str(), errMsg);
        return;
      }
      if (!voiceController_->applyConfig(prevCfg,
                                         nextCfg,
                                         asyncReconnect,
                                         promptNeedsReboot,
                                         errCode,
                                         errMsg)) {
        sendError(id, "save_config", errCode.c_str(), errMsg);
        return;
      }
      configManager_->setActiveConfig(voiceController_->getActiveConfig());
    }

    size_t writtenBytes = 0;
    if (!configManager_->saveActiveConfig(writtenBytes, errCode, errMsg)) {
      sendError(id, "save_config", errCode.c_str(), errMsg);
      return;
    }

    displayOverride_ = -1;
    sendOk(id, "save_config", [this, writtenBytes, asyncReconnect, promptNeedsReboot](JsonObject d) {
      d["persisted"] = true;
      d["bytes"] = writtenBytes;
      d["async"] = asyncReconnect;
      d["promptRequiresReboot"] = promptNeedsReboot;
      JsonObject saved = d["saved"].to<JsonObject>();
      ProfileManager::writeToJson(configManager_->getSavedConfig(), saved);
    });

    emitEvent("config_saved", [this, writtenBytes](JsonObject d) {
      d["profileName"] = configManager_->getSavedConfig().profileName;
      d["bytes"] = writtenBytes;
    });
    return;
  }

  if (strcmp(cmd, "restore_config") == 0) {
    StudioConfig prevCfg = configManager_->getActiveConfig();
    String errCode, errMsg;
    if (!configManager_->restoreSavedConfig(errCode, errMsg)) {
      sendError(id, "restore_config", errCode.c_str(), errMsg);
      return;
    }

    bool asyncReconnect = false;
    bool promptNeedsReboot = false;
    if (!voiceController_->applyConfig(prevCfg,
                                       configManager_->getActiveConfig(),
                                       asyncReconnect,
                                       promptNeedsReboot,
                                       errCode,
                                       errMsg)) {
      sendError(id, "restore_config", errCode.c_str(), errMsg);
      return;
    }

    displayOverride_ = -1;
    sendOk(id, "restore_config", [this, asyncReconnect](JsonObject d) {
      d["restored"] = true;
      d["async"] = asyncReconnect;
      JsonObject active = d["active"].to<JsonObject>();
      ProfileManager::writeToJson(configManager_->getActiveConfig(), active);
    });
    return;
  }

  if (strcmp(cmd, "get_voices") == 0) {
    String providerFilter = "";
    if (req["data"].is<JsonObjectConst>() && req["data"]["provider"].is<const char*>()) {
      String rawFilter = req["data"]["provider"].as<const char*>();
      rawFilter.trim();
      if (!rawFilter.isEmpty()) {
        if (!ProfileManager::normalizeProvider(rawFilter, providerFilter)) {
          sendError(id, "get_voices", "INVALID_PROVIDER", "Fournisseur non supporte (gemini ou openai requis).");
          return;
        }
      }
    }
    sendOk(id, "get_voices", [this, providerFilter](JsonObject d) {
      voiceController_->writeVoicesJson(d, providerFilter);
    });
    return;
  }

  if (strcmp(cmd, "test_voice") == 0) {
    String text = "";
    if (req["data"].is<JsonObjectConst>() && req["data"]["text"].is<const char*>()) {
      text = req["data"]["text"].as<const char*>();
    }
    String errCode, errMsg;
    if (!voiceController_->testVoice(text, errCode, errMsg)) {
      sendError(id, "test_voice", errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, "test_voice", [](JsonObject d) {
      d["accepted"] = true;
      d["async"] = true;
    });
    return;
  }

  if (strcmp(cmd, "test_tone") == 0) {
    String errCode, errMsg;
    if (!voiceController_->testTone(errCode, errMsg)) {
      sendError(id, "test_tone", errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, "test_tone", [](JsonObject d) { d["played"] = true; });
    return;
  }

  if (strcmp(cmd, "start_capture") == 0) {
    String errCode, errMsg;
    if (!voiceController_->startCapture(errCode, errMsg)) {
      sendError(id, "start_capture", errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, "start_capture", [](JsonObject d) {
      d["accepted"] = true;
      d["async"] = true;
    });
    return;
  }

  if (strcmp(cmd, "finish_capture") == 0) {
    String errCode, errMsg;
    if (!voiceController_->finishCapture(errCode, errMsg)) {
      sendError(id, "finish_capture", errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, "finish_capture", [](JsonObject d) {
      d["accepted"] = true;
      d["async"] = true;
    });
    return;
  }

  if (strcmp(cmd, "get_diagnostics") == 0) {
    sendOk(id, "get_diagnostics", [this](JsonObject d) {
      diagnostics_->writeToJson(d, voiceController_->buildRuntimeSnapshot());
      if (appManager_) {
        appManager_->writeDiagnosticsJson(d);
      }
    });
    return;
  }

  if (strcmp(cmd, "reset_defaults") == 0) {
    bool persist = false;
    if (req["data"].is<JsonObjectConst>() && req["data"]["persist"].is<bool>()) {
      persist = req["data"]["persist"].as<bool>();
    }

    StudioConfig prevCfg = configManager_->getActiveConfig();
    String errCode, errMsg;
    if (!configManager_->resetDefaults(persist, errCode, errMsg)) {
      sendError(id, "reset_defaults", errCode.c_str(), errMsg);
      return;
    }

    bool asyncReconnect = false;
    bool promptNeedsReboot = false;
    voiceController_->applyConfig(prevCfg,
                                  configManager_->getActiveConfig(),
                                  asyncReconnect,
                                  promptNeedsReboot,
                                  errCode,
                                  errMsg);

    displayOverride_ = -1;
    sendOk(id, "reset_defaults", [this, persist, asyncReconnect](JsonObject d) {
      d["persisted"] = persist;
      d["async"] = asyncReconnect;
      JsonObject active = d["active"].to<JsonObject>();
      ProfileManager::writeToJson(configManager_->getActiveConfig(), active);
    });
    return;
  }

  // --- Commandes de configuration et identifiants v0.4.0 ---

  if (strcmp(cmd, "get_setup_status") == 0) {
    if (!setupManager_) {
      sendError(id, "get_setup_status", "UNSUPPORTED", "Gestionnaire de configuration indisponible.");
      return;
    }
    sendOk(id, "get_setup_status", [this](JsonObject d) {
      setupManager_->writeSetupStatusJson(d);
    });
    return;
  }

  if (strcmp(cmd, "scan_wifi") == 0) {
    if (!setupManager_) {
      sendError(id, "scan_wifi", "UNSUPPORTED", "Scan Wi-Fi indisponible.");
      return;
    }
    String errCode, errMsg;
    if (!setupManager_->startWifiScan(errCode, errMsg)) {
      sendError(id, "scan_wifi", errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, "scan_wifi", [](JsonObject d) {
      d["accepted"] = true;
      d["async"] = true;
    });
    return;
  }

  if (strcmp(cmd, "test_wifi") == 0 || strcmp(cmd, "configure_wifi") == 0) {
    if (!setupManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Configuration Wi-Fi indisponible.");
      return;
    }
    if (!req["data"].is<JsonObjectConst>()) {
      sendError(id, cmd, "INVALID_ARGS", "Parametres Wi-Fi manquants.");
      return;
    }
    const bool saveOnSuccess = (strcmp(cmd, "configure_wifi") == 0);
    String ssid = req["data"]["ssid"] | "";
    String password = req["data"]["password"] | "";
    bool keepExisting = req["data"]["keepExistingPassword"] | false;
    ssid.trim();

    String errCode, errMsg;
    if (!setupManager_->startWifiTest(ssid, password, saveOnSuccess, keepExisting, errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [saveOnSuccess](JsonObject d) {
      d["accepted"] = true;
      d["async"] = true;
      d["willSave"] = saveOnSuccess;
    });
    return;
  }

  if (strcmp(cmd, "test_provider") == 0 || strcmp(cmd, "configure_provider") == 0) {
    if (!setupManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Configuration du service IA indisponible.");
      return;
    }
    if (!req["data"].is<JsonObjectConst>()) {
      sendError(id, cmd, "INVALID_ARGS", "Parametres du service IA manquants.");
      return;
    }
    const bool saveOnSuccess = (strcmp(cmd, "configure_provider") == 0);
    String provider = req["data"]["provider"] | "";
    String apiKey = req["data"]["apiKey"] | "";
    bool skipTest = req["data"]["skipTest"] | false;

    String errCode, errMsg;
    if (saveOnSuccess && skipTest && credentialsManager_) {
      if (!setupManager_->isUsbConfigAuthorized()) {
        setupManager_->requestPhysicalAuthorization("Enregistrement de la cle API");
        sendError(id, cmd, "AUTH_REQUIRED", "Touche Autoriser sur l'ecran du CoreS3 pour confirmer.");
        return;
      }
      if (!credentialsManager_->saveProviderKey(provider, apiKey, errCode, errMsg)) {
        sendError(id, cmd, errCode.c_str(), errMsg);
        return;
      }
      voiceController_->updateCredentials(credentialsManager_->isWifiConfigured(),
                                          credentialsManager_->getWifiSsid(),
                                          credentialsManager_->getGeminiApiKey(),
                                          credentialsManager_->getOpenAiApiKey());
      sendOk(id, cmd, [this](JsonObject d) {
        d["saved"] = true;
        d["async"] = false;
        setupManager_->writeSetupStatusJson(d);
      });
      return;
    }

    if (!setupManager_->startProviderTest(provider, apiKey, saveOnSuccess, errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [saveOnSuccess](JsonObject d) {
      d["accepted"] = true;
      d["async"] = true;
      d["willSave"] = saveOnSuccess;
    });
    return;
  }

  if (strcmp(cmd, "clear_provider") == 0) {
    if (!credentialsManager_ || !setupManager_) {
      sendError(id, "clear_provider", "UNSUPPORTED", "Suppression de cle indisponible.");
      return;
    }
    if (!req["data"].is<JsonObjectConst>() || !req["data"]["provider"].is<const char*>()) {
      sendError(id, "clear_provider", "INVALID_ARGS", "Fournisseur manquant.");
      return;
    }
    if (!setupManager_->isUsbConfigAuthorized()) {
      setupManager_->requestPhysicalAuthorization("Suppression d'une cle API");
      sendError(id, "clear_provider", "AUTH_REQUIRED", "Touche Autoriser sur l'ecran du CoreS3 pour confirmer.");
      return;
    }
    String provider = req["data"]["provider"].as<const char*>();
    String errCode, errMsg;
    if (!credentialsManager_->clearProviderKey(provider, errCode, errMsg)) {
      sendError(id, "clear_provider", errCode.c_str(), errMsg);
      return;
    }
    voiceController_->updateCredentials(credentialsManager_->isWifiConfigured(),
                                        credentialsManager_->getWifiSsid(),
                                        credentialsManager_->getGeminiApiKey(),
                                        credentialsManager_->getOpenAiApiKey());
    sendOk(id, "clear_provider", [this](JsonObject d) {
      d["cleared"] = true;
      setupManager_->writeSetupStatusJson(d);
    });
    return;
  }

  if (strcmp(cmd, "clear_credentials") == 0) {
    if (!credentialsManager_ || !setupManager_) {
      sendError(id, "clear_credentials", "UNSUPPORTED", "Reinitialisation des identifiants indisponible.");
      return;
    }
    if (!setupManager_->isUsbConfigAuthorized()) {
      setupManager_->requestPhysicalAuthorization("Effacement des identifiants");
      sendError(id, "clear_credentials", "AUTH_REQUIRED", "Touche Autoriser sur l'ecran du CoreS3 pour confirmer.");
      return;
    }
    bool includeConfig = false;
    if (req["data"].is<JsonObjectConst>() && req["data"]["includeConfig"].is<bool>()) {
      includeConfig = req["data"]["includeConfig"].as<bool>();
    }

    String errCode, errMsg;
    if (!credentialsManager_->clearAllCredentials(errCode, errMsg)) {
      sendError(id, "clear_credentials", errCode.c_str(), errMsg);
      return;
    }
    setupManager_->disconnectWifi();
    voiceController_->updateCredentials(false, "", "", "");

    if (includeConfig) {
      configManager_->resetDefaults(true, errCode, errMsg);
    }

    sendOk(id, "clear_credentials", [this, includeConfig](JsonObject d) {
      d["cleared"] = true;
      d["configReset"] = includeConfig;
      setupManager_->writeSetupStatusJson(d);
    });
    return;
  }

  if (strcmp(cmd, "restart_device") == 0) {
    if (!setupManager_) {
      sendError(id, "restart_device", "UNSUPPORTED", "Redemarrage indisponible.");
      return;
    }
    setupManager_->scheduleRestart(350);
    sendOk(id, "restart_device", [](JsonObject d) {
      d["restarting"] = true;
    });
    return;
  }

  // =========================================================================
  // Commandes Moteur d'applications (Firmware v0.5.0 / Studio v0.7.0)
  // =========================================================================

  if (strcmp(cmd, "get_applications") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeApplicationsJson(d); });
    return;
  }

  if (strcmp(cmd, "get_active_application") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeActiveApplicationJson(d); });
    return;
  }

  if (strcmp(cmd, "get_application_status") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeApplicationStatusJson(d); });
    return;
  }

  if (strcmp(cmd, "get_application_config") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeApplicationConfigJson(d); });
    return;
  }

  if (strcmp(cmd, "validate_application") == 0 ||
      strcmp(cmd, "preview_application") == 0 ||
      strcmp(cmd, "activate_application") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    String rawJson;
    if (req["data"].is<JsonObjectConst>()) {
      if (req["data"]["definition"].is<JsonObjectConst>()) {
        serializeJson(req["data"]["definition"], rawJson);
      } else if (req["data"]["rawJson"].is<const char*>()) {
        rawJson = req["data"]["rawJson"].as<const char*>();
      } else if (req["data"]["id"].is<const char*>() && req["data"]["type"].is<const char*>()) {
        serializeJson(req["data"], rawJson);
      }
    }

    String errCode, errMsg;
    if (strcmp(cmd, "validate_application") == 0) {
      ValidatedAppMeta meta;
      if (!appManager_->validateApplication(rawJson, meta, errCode, errMsg)) {
        sendError(id, cmd, errCode.c_str(), errMsg);
        return;
      }
      sendOk(id, cmd, [&meta](JsonObject d) {
        d["valid"] = true;
        d["id"] = meta.id;
        d["type"] = meta.type;
        d["version"] = meta.version;
        d["bytes"] = meta.byteSize;
        d["questionCount"] = meta.questionCount;
      });
      return;
    }

    bool ok = (strcmp(cmd, "preview_application") == 0)
                  ? appManager_->previewApplication(rawJson, errCode, errMsg)
                  : appManager_->activateApplication(rawJson, errCode, errMsg);
    if (!ok) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeActiveApplicationJson(d); });
    return;
  }

  if (strcmp(cmd, "stop_application") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    String errCode, errMsg;
    if (!appManager_->stopApplication(errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeActiveApplicationJson(d); });
    return;
  }

  if (strcmp(cmd, "restore_application") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    String errCode, errMsg;
    if (!appManager_->restoreApplication(errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [this](JsonObject d) { appManager_->writeActiveApplicationJson(d); });
    return;
  }

  if (strcmp(cmd, "app_transfer_begin") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    if (!req["data"].is<JsonObjectConst>()) {
      sendError(id, cmd, "INVALID_ARGS", "Objet data manquant.");
      return;
    }
    JsonObjectConst d = req["data"].as<JsonObjectConst>();
    String transferId = d["transferId"] | "";
    String mode = d["mode"] | "activate";
    size_t totalBytes = d["totalBytes"] | 0;
    uint16_t totalChunks = d["totalChunks"] | 0;
    String crc = d["crc32"] | "";

    String errCode, errMsg;
    if (!appManager_->transferBegin(transferId, mode, totalBytes, totalChunks, crc, errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [transferId, totalBytes, totalChunks](JsonObject out) {
      out["accepted"] = true;
      out["transferId"] = transferId;
      out["totalBytes"] = totalBytes;
      out["totalChunks"] = totalChunks;
    });
    return;
  }

  if (strcmp(cmd, "app_transfer_chunk") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    if (!req["data"].is<JsonObjectConst>()) {
      sendError(id, cmd, "INVALID_ARGS", "Objet data manquant.");
      return;
    }
    JsonObjectConst d = req["data"].as<JsonObjectConst>();
    String transferId = d["transferId"] | "";
    uint16_t index = d["index"] | 0;
    String chunkData = d["chunk"] | "";

    size_t receivedBytes = 0;
    String errCode, errMsg;
    if (!appManager_->transferChunk(transferId, index, chunkData, receivedBytes, errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [transferId, index, receivedBytes](JsonObject out) {
      out["transferId"] = transferId;
      out["index"] = index;
      out["receivedBytes"] = receivedBytes;
    });
    return;
  }

  if (strcmp(cmd, "app_transfer_commit") == 0) {
    if (!appManager_) {
      sendError(id, cmd, "UNSUPPORTED", "Moteur d'applications indisponible.");
      return;
    }
    String transferId = req["data"]["transferId"] | "";
    ValidatedAppMeta meta;
    String mode, errCode, errMsg;
    if (!appManager_->transferCommit(transferId, meta, mode, errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [this, &meta, mode](JsonObject out) {
      out["committed"] = true;
      out["mode"] = mode;
      out["id"] = meta.id;
      out["type"] = meta.type;
      out["version"] = meta.version;
      out["questionCount"] = meta.questionCount;
      appManager_->writeActiveApplicationJson(out);
    });
    return;
  }

  if (strcmp(cmd, "app_transfer_abort") == 0) {
    if (appManager_) {
      String transferId = req["data"]["transferId"] | "";
      appManager_->transferAbort(transferId);
    }
    sendOk(id, cmd, [](JsonObject out) { out["aborted"] = true; });
    return;
  }

  // =========================================================================
  // Commandes Exemples Interactifs (Firmware v0.5.1 / Studio v0.7.1)
  // =========================================================================

  if (strcmp(cmd, "stt_start") == 0) {
    if (!demoController_) {
      sendError(id, cmd, "UNSUPPORTED", "Interactive demo controller unavailable.");
      return;
    }
    uint32_t maxDurationMs = 10000;
    String modeStr = "stt";
    if (req["data"].is<JsonObjectConst>()) {
      maxDurationMs = req["data"]["maxDurationMs"] | 10000;
      modeStr = req["data"]["mode"] | "stt";
    }
    DemoCaptureMode mode =
        (modeStr == "voice_command") ? DemoCaptureMode::VOICE_COMMAND : DemoCaptureMode::STT_ONLY;
    String errCode, errMsg;
    if (!demoController_->startStt(maxDurationMs, mode, errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [maxDurationMs, modeStr](JsonObject out) {
      out["accepted"] = true;
      out["async"] = true;
      out["mode"] = modeStr;
      out["maxDurationMs"] = maxDurationMs;
    });
    return;
  }

  if (strcmp(cmd, "stt_stop") == 0) {
    if (!demoController_) {
      sendError(id, cmd, "UNSUPPORTED", "Interactive demo controller unavailable.");
      return;
    }
    String errCode, errMsg;
    if (!demoController_->stopStt(errCode, errMsg)) {
      sendError(id, cmd, errCode.c_str(), errMsg);
      return;
    }
    sendOk(id, cmd, [](JsonObject out) {
      out["accepted"] = true;
      out["async"] = true;
    });
    return;
  }

  if (strcmp(cmd, "stt_cancel") == 0) {
    if (demoController_) {
      demoController_->cancelStt();
    } else if (voiceController_) {
      voiceController_->cancelCapture();
    }
    sendOk(id, cmd, [](JsonObject out) { out["cancelled"] = true; });
    return;
  }

  if (strcmp(cmd, "exec_local_command") == 0) {
    if (!demoController_) {
      sendError(id, cmd, "UNSUPPORTED", "Interactive demo controller unavailable.");
      return;
    }
    if (!req["data"].is<JsonObjectConst>()) {
      sendError(id, cmd, "INVALID_ARGS", "Missing data object.");
      return;
    }
    String command = req["data"]["command"] | "";
    String param = req["data"]["param"] | "";
    command.trim();
    param.trim();
    LocalCommandExecResult execRes =
        demoController_->executeLocalCommand(command, param, useEnglishDisplay());
    if (!execRes.executed) {
      sendError(id, cmd, execRes.errorCode.c_str(), execRes.errorMessage);
      return;
    }
    sendOk(id, cmd, [&execRes](JsonObject out) {
      out["executed"] = true;
      out["command"] = execRes.command;
      out["param"] = execRes.param;
      out["result"] = execRes.resultText;
    });
    return;
  }

  if (strcmp(cmd, "demo_exit") == 0) {
    if (demoController_) {
      demoController_->exitDemo();
    }
    sendOk(id, cmd, [](JsonObject out) { out["exited"] = true; });
    return;
  }

  sendError(id, cmd, "UNKNOWN_COMMAND", String("Commande inconnue : ") + cmd);
}

}  // namespace vkstudio
