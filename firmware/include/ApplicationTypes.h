#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <stdint.h>
#include <vector>

namespace vkstudio {

struct HardwareCapabilities {
  bool display = true;
  bool touch = true;
  bool microphone = true;
  bool speaker = true;
  bool buttons = false;
  bool leds = false;
  bool storage = true;
  bool sensors = false;

  bool hasCapability(const String& cap) const {
    if (cap == "display") return display;
    if (cap == "touch") return touch;
    if (cap == "microphone") return microphone;
    if (cap == "speaker") return speaker;
    if (cap == "buttons") return buttons;
    if (cap == "leds") return leds;
    if (cap == "storage") return storage;
    if (cap == "sensors") return sensors;
    if (cap == "tts") return speaker;
    if (cap == "stt") return microphone;
    return false;
  }

  void writeToJson(JsonArray arr) const {
    if (display) arr.add("display");
    if (touch) arr.add("touch");
    if (microphone) arr.add("microphone");
    if (speaker) arr.add("speaker");
    if (buttons) arr.add("buttons");
    if (leds) arr.add("leds");
    if (storage) arr.add("storage");
    if (sensors) arr.add("sensors");
  }
};

enum class ApplicationState : uint8_t {
  IDLE = 0,
  LOADED,
  RUNNING,
  PREVIEW,
  STOPPED,
  ERROR
};

inline const char* applicationStateToString(ApplicationState st) {
  switch (st) {
    case ApplicationState::IDLE: return "IDLE";
    case ApplicationState::LOADED: return "LOADED";
    case ApplicationState::RUNNING: return "RUNNING";
    case ApplicationState::PREVIEW: return "PREVIEW";
    case ApplicationState::STOPPED: return "STOPPED";
    case ApplicationState::ERROR:
    default: return "ERROR";
  }
}

enum class ApplicationEventType : uint8_t {
  NONE = 0,
  STOP_REQUESTED,
  LANGUAGE_CHANGED
};

struct ApplicationEvent {
  ApplicationEventType type = ApplicationEventType::NONE;
  bool english = false;
};

struct ApplicationMetrics {
  uint32_t lastLoadDurationMs = 0;
  uint32_t lastSwitchDurationMs = 0;
  uint32_t switchCount = 0;
  uint32_t lastErrorCount = 0;
};

struct QuizQuestion {
  String id;
  String textFr;
  String textEn;
  String answersFr[3];
  String answersEn[3];
  uint8_t correctIndex = 0;
};

struct QuizSettings {
  String topic = "general";
  uint16_t questionCount = 5;
  String language = "fr-CH";
  bool voiceEnabled = true;
  bool randomOrder = true;
  bool feedbackImmediate = true;
};

struct QuizDefinition {
  String id = "interactive-quiz";
  String version = "0.1.0";
  String nameFr = "Quiz interactif";
  String nameEn = "Interactive Quiz";
  QuizSettings settings;
  std::vector<QuizQuestion> questions;
};

inline uint32_t computeCrc32(const uint8_t* data, size_t length) {
  uint32_t crc = 0xFFFFFFFFUL;
  for (size_t i = 0; i < length; ++i) {
    crc ^= data[i];
    for (int bit = 0; bit < 8; ++bit) {
      if (crc & 1U) {
        crc = (crc >> 1U) ^ 0xEDB88320UL;
      } else {
        crc >>= 1U;
      }
    }
  }
  return ~crc;
}

inline String crc32ToHex(uint32_t crc) {
  char buf[9];
  snprintf(buf, sizeof(buf), "%08lx", static_cast<unsigned long>(crc));
  return String(buf);
}

}  // namespace vkstudio
