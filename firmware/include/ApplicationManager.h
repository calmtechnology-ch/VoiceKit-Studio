#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <functional>
#include "ApplicationBase.h"
#include "ApplicationStorage.h"
#include "ApplicationTypes.h"
#include "ApplicationValidator.h"
#include "AssistantApplication.h"
#include "ConfigManager.h"
#include "DisplayUI.h"
#include "QuizApplication.h"
#include "VoiceController.h"

namespace vkstudio {

struct ApplicationManagerCallbacks {
  std::function<void(const char* eventName, std::function<void(JsonObject)> fillData)> onEmitEvent;
};

class ApplicationManager {
 public:
  void begin(ConfigManager* configManager,
             VoiceController* voiceController,
             DisplayUI* displayUi,
             ApplicationManagerCallbacks callbacks);

  void update();
  void handleStop();
  void onDisplayOverlayDismissed();

  bool activeAppOwnsDisplay() const;
  const char* activeAppId() const { return activeApp_ ? activeApp_->id() : "personal-assistant"; }
  const char* persistedAppId() const { return persistedAppId_.c_str(); }
  bool isPreviewActive() const { return isPreview_; }
  ApplicationState state() const { return state_; }
  const HardwareCapabilities& hardwareCapabilities() const { return hwCaps_; }
  const ApplicationMetrics& metrics() const { return metrics_; }

  // Opérations applicatives directes
  bool validateApplication(const String& rawJson,
                           ValidatedAppMeta& outMeta,
                           String& outErrorCode,
                           String& outErrorMessage) const;

  bool previewApplication(const String& rawJson,
                          String& outErrorCode,
                          String& outErrorMessage);

  bool activateApplication(const String& rawJson,
                           String& outErrorCode,
                           String& outErrorMessage);

  bool stopApplication(String& outErrorCode, String& outErrorMessage);
  bool restoreApplication(String& outErrorCode, String& outErrorMessage);
  bool activatePersonalAssistant(bool persist, String& outErrorCode, String& outErrorMessage);

  // Transfert USB fragmenté avec vérification CRC32
  bool transferBegin(const String& transferId,
                     const String& mode,
                     size_t totalBytes,
                     uint16_t totalChunks,
                     const String& expectedCrc32,
                     String& outErrorCode,
                     String& outErrorMessage);

  bool transferChunk(const String& transferId,
                     uint16_t index,
                     const String& chunkData,
                     size_t& outReceivedBytes,
                     String& outErrorCode,
                     String& outErrorMessage);

  bool transferCommit(const String& transferId,
                      ValidatedAppMeta& outMeta,
                      String& outMode,
                      String& outErrorCode,
                      String& outErrorMessage);

  void transferAbort(const String& transferId = "");

  // Sérialisation protocole
  void writeApplicationsJson(JsonObject obj) const;
  void writeActiveApplicationJson(JsonObject obj) const;
  void writeApplicationStatusJson(JsonObject obj) const;
  void writeApplicationConfigJson(JsonObject obj) const;
  void writeDiagnosticsJson(JsonObject obj) const;

 private:
  struct TransferSession {
    bool active = false;
    String transferId;
    String mode;  // "validate" | "preview" | "activate"
    size_t expectedBytes = 0;
    uint16_t expectedChunks = 0;
    uint16_t receivedChunks = 0;
    String expectedCrc32;
    String buffer;
    uint32_t lastActivityMs = 0;
  };

  bool switchToApplication(const String& rawJson,
                           bool previewMode,
                           bool persistToStorage,
                           String& outErrorCode,
                           String& outErrorMessage);

  void emitEvent(const char* name, std::function<void(JsonObject)> fillData);
  void emitApplicationError(const char* code, const String& msg);
  void emitApplicationChanged(const char* reason);
  void resetTransfer();

  HardwareCapabilities hwCaps_;
  ApplicationStorage storage_;
  AssistantApplication assistantApp_;
  QuizApplication quizApp_;
  ApplicationManagerCallbacks callbacks_;

  ApplicationBase* activeApp_ = nullptr;
  ApplicationState state_ = ApplicationState::IDLE;
  bool isPreview_ = false;
  String persistedAppId_ = "personal-assistant";
  ApplicationMetrics metrics_;
  TransferSession transfer_;
};

}  // namespace vkstudio
