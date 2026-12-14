#include "AssistantApplication.h"
#include "ProfileManager.h"

namespace vkstudio {

void AssistantApplication::bind(ConfigManager* configManager,
                                VoiceController* voiceController,
                                DisplayUI* displayUi) {
  configManager_ = configManager;
  voiceController_ = voiceController;
  displayUi_ = displayUi;
}

bool AssistantApplication::load(const String& rawJson,
                                String& outErrorCode,
                                String& outErrorMessage) {
  (void)rawJson;
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool AssistantApplication::start() {
  running_ = true;
  if (displayUi_) {
    displayUi_->invalidate();
  }
  return true;
}

void AssistantApplication::update() {
  // L'Assistant personnel est piloté directement par VoiceController et DisplayUI dans loop()
  // afin de garantir zéro régression par rapport à la v0.4.1 / v0.6.1.
}

void AssistantApplication::handleEvent(const ApplicationEvent& ev) {
  if (ev.type == ApplicationEventType::STOP_REQUESTED && voiceController_) {
    voiceController_->triggerStop();
  }
}

void AssistantApplication::stop() {
  if (voiceController_ && voiceController_->isBusy()) {
    voiceController_->triggerStop();
  }
  running_ = false;
}

void AssistantApplication::writeStatusJson(JsonObject obj) const {
  obj["running"] = running_;
  if (voiceController_ && configManager_) {
    obj["assistantName"] = configManager_->getActiveConfig().assistantName;
    obj["provider"] = voiceController_->getEffectiveProvider();
    obj["state"] = DisplayUI::displayStateToCode(voiceController_->getDisplayState());
  }
}

void AssistantApplication::writeConfigJson(JsonObject obj) const {
  if (configManager_) {
    ProfileManager::writeToJson(configManager_->getActiveConfig(), obj);
  }
}

}  // namespace vkstudio
