#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include "ApplicationTypes.h"

namespace vkstudio {

struct ValidatedAppMeta {
  uint8_t schemaVersion = 1;
  String id;
  String version;
  String type;
  String nameFr;
  String nameEn;
  size_t byteSize = 0;
  uint16_t questionCount = 0;
};

class ApplicationValidator {
 public:
  static bool validateRawJson(const String& rawJson,
                              const HardwareCapabilities& hwCaps,
                              ValidatedAppMeta& outMeta,
                              QuizDefinition* outQuizDef,
                              String& outErrorCode,
                              String& outErrorMessage);

  static bool isValidSlug(const String& id);
  static bool containsForbiddenSecret(JsonVariantConst node, String& outOffendingKey);
  static bool looksLikeSecretValue(const String& value);
};

}  // namespace vkstudio
