#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include "ApplicationTypes.h"

namespace vkstudio {

class ApplicationBase {
 public:
  virtual ~ApplicationBase() = default;

  virtual const char* id() const = 0;
  virtual const char* type() const = 0;
  virtual const char* nameFr() const = 0;
  virtual const char* nameEn() const = 0;
  virtual const char* version() const = 0;

  virtual bool load(const String& rawJson, String& outErrorCode, String& outErrorMessage) = 0;
  virtual bool start() = 0;
  virtual void update() = 0;
  virtual void handleEvent(const ApplicationEvent& ev) = 0;
  virtual void stop() = 0;

  virtual bool ownsDisplay() const = 0;
  virtual void writeStatusJson(JsonObject obj) const = 0;
  virtual void writeConfigJson(JsonObject obj) const = 0;
};

}  // namespace vkstudio
