#pragma once

#include <Arduino.h>
#include <functional>
#include "ApplicationBase.h"
#include "ApplicationValidator.h"
#include "QuizEngine.h"
#include "QuizView.h"
#include "VoiceController.h"

namespace vkstudio {

struct QuizAppCallbacks {
  std::function<void(const char* eventName, std::function<void(JsonObject)> fillData)> onEmitEvent;
  std::function<void()> onReturnToAssistant;
};

class QuizApplication : public ApplicationBase {
 public:
  void bind(VoiceController* voiceController,
            const HardwareCapabilities* hwCaps,
            QuizAppCallbacks callbacks);

  void setPreviewMode(bool preview) { isPreview_ = preview; }
  void invalidateView() { view_.invalidate(); }

  const char* id() const override { return engine_.isLoaded() ? engine_.definition().id.c_str() : "interactive-quiz"; }
  const char* type() const override { return "quiz"; }
  const char* nameFr() const override { return engine_.isLoaded() ? engine_.definition().nameFr.c_str() : "Quiz interactif"; }
  const char* nameEn() const override { return engine_.isLoaded() ? engine_.definition().nameEn.c_str() : "Interactive Quiz"; }
  const char* version() const override { return engine_.isLoaded() ? engine_.definition().version.c_str() : "0.1.0"; }

  bool load(const String& rawJson, String& outErrorCode, String& outErrorMessage) override;
  bool start() override;
  void update() override;
  void handleEvent(const ApplicationEvent& ev) override;
  void stop() override;

  bool ownsDisplay() const override { return true; }
  void writeStatusJson(JsonObject obj) const override;
  void writeConfigJson(JsonObject obj) const override;

  // Permet aussi de piloter un essai depuis USB si nécessaire
  bool isRunning() const { return running_; }

 private:
  QuizViewState buildViewState() const;
  void speakCurrentQuestion();
  void speakResult();
  void speakSummary();
  void stopSpeechIfNeeded();
  void emitQuizProgress();
  void emitQuizAnswer(int8_t selectedIndex, bool correct);
  void emitQuizCompleted();

  VoiceController* voiceController_ = nullptr;
  const HardwareCapabilities* hwCaps_ = nullptr;
  QuizAppCallbacks callbacks_;
  QuizEngine engine_;
  QuizView view_;

  bool running_ = false;
  bool isPreview_ = false;
};

}  // namespace vkstudio
