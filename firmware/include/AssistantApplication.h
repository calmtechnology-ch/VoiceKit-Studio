#pragma once

#include "ApplicationBase.h"
#include "ConfigManager.h"
#include "DisplayUI.h"
#include "VoiceController.h"

namespace vkstudio {

class AssistantApplication : public ApplicationBase {
 public:
  void bind(ConfigManager* configManager,
            VoiceController* voiceController,
            DisplayUI* displayUi);

  const char* id() const override { return "personal-assistant"; }
  const char* type() const override { return "assistant"; }
  const char* nameFr() const override { return "Assistant personnel"; }
  const char* nameEn() const override { return "Personal Assistant"; }
  const char* version() const override { return "1.0.0"; }

  bool load(const String& rawJson, String& outErrorCode, String& outErrorMessage) override;
  bool start() override;
  void update() override;
  void handleEvent(const ApplicationEvent& ev) override;
  void stop() override;

  bool ownsDisplay() const override { return false; }
  void writeStatusJson(JsonObject obj) const override;
  void writeConfigJson(JsonObject obj) const override;

 private:
  ConfigManager* configManager_ = nullptr;
  VoiceController* voiceController_ = nullptr;
  DisplayUI* displayUi_ = nullptr;
  bool running_ = false;
};

}  // namespace vkstudio
