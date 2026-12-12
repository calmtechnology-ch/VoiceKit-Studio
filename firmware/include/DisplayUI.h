#pragma once

#include <Arduino.h>
#include <functional>
#include <stdint.h>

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

struct DisplayViewModel {
  String assistantName = "Oscar";
  String provider = "gemini";
  String voice = "Kore";
  uint8_t volume = 65;
  bool muted = false;
  bool wifiConnected = false;
  int32_t wifiRssi = 0;
  String sessionLabel = "Hors ligne";
  String infoLine = "";
  DisplayState state = DisplayState::BOOTING;
};

class DisplayUI {
 public:
  void begin(std::function<void()> onMainButton, std::function<void()> onStopButton);
  void update(const DisplayViewModel& vm);
  void pollTouch();

  static const char* displayStateToCode(DisplayState state);
  static const char* displayStateToFrench(DisplayState state);

 private:
  void renderFull(const DisplayViewModel& vm);
  void drawHeader(const DisplayViewModel& vm);
  void drawStatusArea(const DisplayViewModel& vm);
  void drawButtons(const DisplayViewModel& vm);
  bool hasChanged(const DisplayViewModel& vm) const;

  std::function<void()> onMainButton_;
  std::function<void()> onStopButton_;

  DisplayViewModel lastVm_;
  bool renderedOnce_ = false;
  bool wasTouching_ = false;
  uint32_t lastTouchActionMs_ = 0;
};

}  // namespace vkstudio
