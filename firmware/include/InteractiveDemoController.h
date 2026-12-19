#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <functional>
#include <stdint.h>
#include "DisplayUI.h"
#include "VoiceCommandMatcher.h"
#include "VoiceController.h"

namespace vkstudio {

enum class DemoCaptureMode : uint8_t {
  NONE = 0,
  STT_ONLY,
  VOICE_COMMAND
};

enum class SttUiState : uint8_t {
  READY = 0,
  LISTENING,
  ANALYZING,
  DONE,
  CANCELLED,
  SILENCE,
  ERROR
};

struct LocalCommandMatch {
  bool recognized = false;
  String command;
  String param;
  voice_cmd::RejectionReason rejectionReason = voice_cmd::RejectionReason::NONE;
};

struct LocalCommandExecResult {
  bool executed = false;
  String command;
  String param;
  String resultText;
  String errorCode;
  String errorMessage;
};

struct InteractiveDemoCallbacks {
  std::function<void(const char* eventName, std::function<void(JsonObject)> fillData)> onEmitEvent;
  std::function<bool()> isEnglish;
};

class InteractiveDemoController {
 public:
  void begin(VoiceController* voiceController,
             DisplayUI* displayUi,
             InteractiveDemoCallbacks callbacks);

  void update();

  bool isDisplayActive() const { return displayActive_; }
  bool isCaptureActive() const { return captureMode_ != DemoCaptureMode::NONE; }
  DemoCaptureMode captureMode() const { return captureMode_; }

  // STT / Voice Command capture lifecycle
  bool startStt(uint32_t maxDurationMs,
                DemoCaptureMode mode,
                String& outErrorCode,
                String& outErrorMessage);
  bool stopStt(String& outErrorCode, String& outErrorMessage);
  void cancelStt();
  void exitDemo();
  void handleStop();
  void onDisplayOverlayDismissed();

  // Closed allow-list local command parser & executor
  static LocalCommandMatch matchVoiceCommand(const String& transcript);
  LocalCommandExecResult executeLocalCommand(const String& command,
                                             const String& param,
                                             bool english);

  // Hooks called by VoiceController callbacks
  void onTranscriptReceived(const String& text, bool isFinal);
  void onSilenceDetected(const String& reason);
  void onCaptureProcessingStarted();
  bool shouldSuppressAiSpeech() const;

 private:
  void finalizeSttSuccess(const String& transcript);
  void finalizeSttFailure(const char* reason, const String& message);
  void renderSttScreen();
  void renderCommandBanner(const String& text, uint16_t bgColor, uint16_t fgColor);
  void emitEvent(const char* name, std::function<void(JsonObject)> fillData);
  bool isEnglish() const;

  static String normalizeForMatching(const String& input);

  VoiceController* voiceController_ = nullptr;
  DisplayUI* displayUi_ = nullptr;
  InteractiveDemoCallbacks callbacks_;

  DemoCaptureMode captureMode_ = DemoCaptureMode::NONE;
  DemoCaptureMode lastCaptureMode_ = DemoCaptureMode::STT_ONLY;
  SttUiState uiState_ = SttUiState::READY;
  bool displayActive_ = false;
  bool waitingForFinal_ = false;
  bool sttUiDirty_ = false;

  uint32_t captureStartedMs_ = 0;
  uint32_t maxDurationMs_ = 10000;
  uint32_t processingStartedMs_ = 0;
  uint32_t lastLevelEmitMs_ = 0;
  uint32_t lastRmsBarDrawMs_ = 0;
  uint32_t peakRms_ = 0;

  String interimText_;
  String finalText_;
  String statusMessage_;
};

}  // namespace vkstudio
