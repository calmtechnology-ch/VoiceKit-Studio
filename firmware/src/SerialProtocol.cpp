#include "SerialProtocol.h"
#include "ProfileManager.h"
#include "Version.h"

namespace vkstudio {

void SerialProtocol::begin(ConfigManager* configManager,
                           VoiceController* voiceController,
                           Diagnostics* diagnostics) {
  configManager_ = configManager;
  voiceController_ = voiceController;
  diagnostics_ = diagnostics;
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
    sendOk(id, "stop", [](JsonObject d) { d["stopped"] = true; });
    return;
  }

  if (strcmp(cmd, "hello") == 0) {
    sendOk(id, "hello", [this](JsonObject d) {
      d["firmware"] = kFirmwareName;
      d["version"] = kFirmwareVersion;
      d["voiceKitVersion"] = kVoiceKitExpectedVersion;
      d["board"] = kBoardName;
      d["protocolVersion"] = kProtocolVersion;
      d["schemaVersion"] = kConfigSchemaVersion;
      d["hasSaved"] = configManager_->hasSavedConfig();
    });
    return;
  }

  if (strcmp(cmd, "get_capabilities") == 0) {
    sendOk(id, "get_capabilities", [this](JsonObject d) {
      voiceController_->writeCapabilitiesJson(d);
    });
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

    sendOk(id, "reset_defaults", [this, persist, asyncReconnect](JsonObject d) {
      d["persisted"] = persist;
      d["async"] = asyncReconnect;
      JsonObject active = d["active"].to<JsonObject>();
      ProfileManager::writeToJson(configManager_->getActiveConfig(), active);
    });
    return;
  }

  sendError(id, cmd, "UNKNOWN_COMMAND", String("Commande inconnue : ") + cmd);
}

}  // namespace vkstudio
