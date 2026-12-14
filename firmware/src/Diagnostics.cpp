#include "Diagnostics.h"
#include <esp_heap_caps.h>
#include <esp_system.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include "Version.h"

namespace vkstudio {

void Diagnostics::begin() {
  bootMs_ = millis();
  updateUsAccum_ = 0;
  updateSampleCount_ = 0;
  avgUpdateUs_ = 0;
  loopUsAccum_ = 0;
  loopSampleCount_ = 0;
  avgLoopUs_ = 0;
  errorCount_ = 0;
  lastError_ = "";
  lastLatencyMs_ = -1;
}

void Diagnostics::recordVoiceUpdateDurationUs(uint32_t durationUs) {
  updateUsAccum_ += durationUs;
  updateSampleCount_++;
  if (updateSampleCount_ >= 128) {
    avgUpdateUs_ = static_cast<uint32_t>(updateUsAccum_ / updateSampleCount_);
    updateUsAccum_ = 0;
    updateSampleCount_ = 0;
  } else if (avgUpdateUs_ == 0) {
    avgUpdateUs_ = static_cast<uint32_t>(updateUsAccum_ / updateSampleCount_);
  }
}

void Diagnostics::recordMainLoopDurationUs(uint32_t durationUs) {
  loopUsAccum_ += durationUs;
  loopSampleCount_++;
  if (loopSampleCount_ >= 128) {
    avgLoopUs_ = static_cast<uint32_t>(loopUsAccum_ / loopSampleCount_);
    loopUsAccum_ = 0;
    loopSampleCount_ = 0;
  } else if (avgLoopUs_ == 0) {
    avgLoopUs_ = static_cast<uint32_t>(loopUsAccum_ / loopSampleCount_);
  }
}

void Diagnostics::recordError(const String& message) {
  errorCount_++;
  lastError_ = message;
}

void Diagnostics::recordLatencyMs(int32_t latencyMs) {
  if (latencyMs >= 0) {
    lastLatencyMs_ = latencyMs;
  }
}

uint32_t Diagnostics::getAvgVoiceUpdateUs() const {
  if (updateSampleCount_ > 0 && avgUpdateUs_ == 0) {
    return static_cast<uint32_t>(updateUsAccum_ / updateSampleCount_);
  }
  return avgUpdateUs_;
}

uint32_t Diagnostics::getAvgMainLoopUs() const {
  if (loopSampleCount_ > 0 && avgLoopUs_ == 0) {
    return static_cast<uint32_t>(loopUsAccum_ / loopSampleCount_);
  }
  return avgLoopUs_;
}

void Diagnostics::writeToJson(JsonObject obj, const VoiceRuntimeSnapshot& snap) const {
  obj["studioVersion"] = kFirmwareVersion;
  obj["voiceKitVersion"] = kVoiceKitExpectedVersion;
  obj["uptimeMs"] = millis() - bootMs_;
  obj["wifiConfigured"] = snap.wifiConfigured;
  obj["wifiConnected"] = snap.wifiConnected;
  obj["rssiDbm"] = snap.wifiConnected ? snap.wifiRssi : 0;
  obj["provider"] = snap.provider;
  obj["model"] = snap.model;
  obj["sessionState"] = snap.sessionState;

  obj["freeHeapBytes"] = static_cast<uint32_t>(heap_caps_get_free_size(MALLOC_CAP_INTERNAL));
  obj["minFreeHeapBytes"] = static_cast<uint32_t>(heap_caps_get_minimum_free_size(MALLOC_CAP_INTERNAL));
  obj["largestFreeBlockBytes"] = static_cast<uint32_t>(heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL));
  obj["freeDmaBytes"] = static_cast<uint32_t>(heap_caps_get_free_size(MALLOC_CAP_DMA));
  obj["freePsramBytes"] = static_cast<uint32_t>(heap_caps_get_free_size(MALLOC_CAP_SPIRAM));
  obj["taskCount"] = static_cast<uint32_t>(uxTaskGetNumberOfTasks());
  obj["avgVoiceUpdateUs"] = getAvgVoiceUpdateUs();
  obj["avgMainLoopUs"] = getAvgMainLoopUs();
  obj["reconnectCount"] = snap.reconnectCount;
  obj["errorCount"] = errorCount_;
  obj["lastError"] = lastError_;
  obj["responseLatencyMs"] =
      (snap.lastResponseLatencyMs >= 0) ? snap.lastResponseLatencyMs : lastLatencyMs_;
}

}  // namespace vkstudio
