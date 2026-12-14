#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <stdint.h>

namespace vkstudio {

struct VoiceRuntimeSnapshot {
  bool wifiConfigured = false;
  bool wifiConnected = false;
  int32_t wifiRssi = 0;
  String provider = "gemini";
  String model = "";
  String sessionState = "DISCONNECTED";
  uint32_t reconnectCount = 0;
  int32_t lastResponseLatencyMs = -1;
};

class Diagnostics {
 public:
  void begin();

  void recordVoiceUpdateDurationUs(uint32_t durationUs);
  void recordMainLoopDurationUs(uint32_t durationUs);
  void recordError(const String& message);
  void recordLatencyMs(int32_t latencyMs);

  uint32_t getErrorCount() const { return errorCount_; }
  const String& getLastError() const { return lastError_; }
  uint32_t getAvgVoiceUpdateUs() const;
  uint32_t getAvgMainLoopUs() const;
  int32_t getLastLatencyMs() const { return lastLatencyMs_; }

  void writeToJson(JsonObject obj, const VoiceRuntimeSnapshot& snap) const;

 private:
  uint32_t bootMs_ = 0;
  uint64_t updateUsAccum_ = 0;
  uint32_t updateSampleCount_ = 0;
  uint32_t avgUpdateUs_ = 0;
  uint64_t loopUsAccum_ = 0;
  uint32_t loopSampleCount_ = 0;
  uint32_t avgLoopUs_ = 0;
  uint32_t errorCount_ = 0;
  String lastError_ = "";
  int32_t lastLatencyMs_ = -1;
};

}  // namespace vkstudio
