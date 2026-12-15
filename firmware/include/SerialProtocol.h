#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <functional>
#include "AppConfig.h"
#include "ApplicationManager.h"
#include "ConfigManager.h"
#include "CredentialsManager.h"
#include "Diagnostics.h"
#include "SetupManager.h"
#include "VoiceController.h"

namespace vkstudio {

class InteractiveDemoController;

class SerialProtocol {
 public:
  void begin(ConfigManager* configManager,
             VoiceController* voiceController,
             Diagnostics* diagnostics,
             CredentialsManager* credentialsManager = nullptr,
             SetupManager* setupManager = nullptr,
             ApplicationManager* appManager = nullptr,
             InteractiveDemoController* demoController = nullptr);

  void poll();
  bool useEnglishDisplay() const {
    return displayOverride_ < 0 ? configManager_->getActiveConfig().language.startsWith("en-")
                                : displayOverride_ == 1;
  }
  void emitEvent(const char* eventName, std::function<void(JsonObject)> fillData);

 private:
  void processLine(const String& line);
  void sendJson(const JsonDocument& doc);
  void sendOk(uint32_t id, const char* cmd, std::function<void(JsonObject)> fillData = nullptr);
  void sendError(uint32_t id, const char* cmd, const char* errorCode, const String& message);

  ConfigManager* configManager_ = nullptr;
  VoiceController* voiceController_ = nullptr;
  Diagnostics* diagnostics_ = nullptr;
  CredentialsManager* credentialsManager_ = nullptr;
  SetupManager* setupManager_ = nullptr;
  ApplicationManager* appManager_ = nullptr;
  InteractiveDemoController* demoController_ = nullptr;

  int8_t displayOverride_ = -1;  // Temporary UI choice before provisioning completes.
  String rxBuffer_;
  bool discardUntilNewline_ = false;
};

}  // namespace vkstudio
