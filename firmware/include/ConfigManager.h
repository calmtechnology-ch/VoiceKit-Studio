#pragma once

#include <Arduino.h>
#include "AppConfig.h"

namespace vkstudio {

class ConfigManager {
 public:
  void begin();

  const StudioConfig& getActiveConfig() const { return activeConfig_; }
  const StudioConfig& getSavedConfig() const { return savedConfig_; }
  bool hasSavedConfig() const { return hasSaved_; }
  bool isModifiedSinceSave() const;

  void setActiveConfig(const StudioConfig& cfg);
  bool saveActiveConfig(size_t& outBytes, String& outErrorCode, String& outErrorMessage);
  bool restoreSavedConfig(String& outErrorCode, String& outErrorMessage);
  bool resetDefaults(bool persist, String& outErrorCode, String& outErrorMessage);

 private:
  static constexpr const char* kNvsNamespace = "vkstudio";
  static constexpr const char* kNvsKeyConfig = "active_cfg";
  static constexpr uint32_t kMinSaveIntervalMs = 500;

  bool loadFromNvs(StudioConfig& outConfig);

  StudioConfig activeConfig_;
  StudioConfig savedConfig_;
  bool hasSaved_ = false;
  uint32_t lastSaveMs_ = 0;
};

}  // namespace vkstudio
