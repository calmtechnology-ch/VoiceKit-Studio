#pragma once

#include <Arduino.h>

namespace vkstudio {

class ApplicationStorage {
 public:
  bool begin();
  bool isMounted() const { return mounted_; }

  bool saveApplication(const String& appId,
                       const String& rawJson,
                       String& outErrorCode,
                       String& outErrorMessage);

  bool loadApplication(String& outAppId,
                       String& outRawJson,
                       String& outErrorCode,
                       String& outErrorMessage);

  bool clearSavedApplication();
  bool hasSavedApplication() const;

 private:
  static constexpr const char* kDirPath = "/vkapps";
  static constexpr const char* kAppFilePath = "/vkapps/active_app.json";
  static constexpr const char* kMetaFilePath = "/vkapps/meta.json";

  bool mounted_ = false;
};

}  // namespace vkstudio
