#pragma once

#include <Arduino.h>
#include <functional>
#include <stdint.h>
#include "SetupManager.h"

namespace vkstudio {

enum class DisplayState : uint8_t {
  BOOTING = 0,
  WIFI_CONNECTING,
  AI_CONNECTING,
  READY,
  LISTENING,
  PROCESSING,
  SPEAKING,
  ERROR,
  OFFLINE
};

enum class MainButtonAction : uint8_t {
  NONE = 0,
  START_CAPTURE,
  FINISH_CAPTURE,
  INTERRUPT_STOP,
  RECOVER_ERROR
};

struct ContextualButtonSpec {
  const char* label = "INDISPONIBLE";
  uint16_t color = 0x9CF3;
  bool enabled = false;
  MainButtonAction action = MainButtonAction::NONE;
};

struct DisplayViewModel {
  bool english = false;
  String assistantName = "Oscar";
  String provider = "gemini";
  String voice = "Kore";
  uint8_t volume = 65;
  bool muted = false;
  bool wifiConnected = false;
  int32_t wifiRssi = 0;
  String infoLine = "";
  bool canRecoverError = false;
  DisplayState state = DisplayState::BOOTING;
  SetupUiState setupState = SetupUiState::NONE;
  String setupInfoLine = "";
  String authReason = "";
};

class DisplayUI {
 public:
  void begin(std::function<void()> onMainButton,
             std::function<void()> onStopButton,
             std::function<void()> onSetupButton = nullptr);
  void update(const DisplayViewModel& vm);
  void pollTouch();
  void invalidate() { renderedOnce_ = false; }

  static const char* displayStateToCode(DisplayState state);
  static const char* displayStateToFrench(DisplayState state);
  static ContextualButtonSpec resolveContextualButton(const DisplayViewModel& vm);

 private:
  void renderFull(const DisplayViewModel& vm);
  void renderSetupScreen(const DisplayViewModel& vm);
  void drawHeader(const DisplayViewModel& vm);
  void drawStatusArea(const DisplayViewModel& vm);
  void drawMainButton(const DisplayViewModel& vm);
  bool hasChanged(const DisplayViewModel& vm) const;

  std::function<void()> onMainButton_;
  std::function<void()> onStopButton_;
  std::function<void()> onSetupButton_;

  DisplayViewModel lastVm_;
  bool renderedOnce_ = false;
  bool wasTouching_ = false;
  uint32_t lastTouchActionMs_ = 0;
};

}  // namespace vkstudio
