#pragma once

#include <Arduino.h>
#include <stdint.h>
#include "QuizEngine.h"

namespace vkstudio {

enum class QuizUiAction : uint8_t {
  NONE = 0,
  START,
  ANSWER_A,
  ANSWER_B,
  ANSWER_C,
  NEXT,
  REPLAY_AUDIO,
  STOP_AUDIO,
  REPLAY_GAME,
  OPEN_REVIEW,
  NEXT_REVIEW,
  CLOSE_REVIEW,
  RETURN_ASSISTANT
};

struct QuizViewState {
  QuizScreen screen = QuizScreen::HOME;
  bool english = false;
  bool voiceEnabled = false;
  bool ttsAvailable = false;
  bool isSpeaking = false;
  bool feedbackImmediate = true;
  bool isPreview = false;
  uint16_t currentPosition = 0;
  uint16_t totalQuestions = 0;
  uint16_t score = 0;
  uint8_t successPercent = 0;
  uint16_t reviewIndex = 0;
  int8_t lastSelected = -1;
  bool lastCorrect = false;
  String quizName;
  String topic;
  String questionText;
  String answers[3];
  uint8_t correctIndex = 0;
};

class QuizView {
 public:
  void begin();
  void invalidate() { renderedOnce_ = false; }
  void render(const QuizViewState& state);
  QuizUiAction pollTouch(const QuizViewState& state);

  static String toDisplayAscii(const String& utf8);
  static String topicDisplayLabel(const String& topic, bool english);

 private:
  bool hasChanged(const QuizViewState& state) const;
  void renderHome(const QuizViewState& state);
  void renderQuestion(const QuizViewState& state);
  void renderResult(const QuizViewState& state);
  void renderSummary(const QuizViewState& state);
  void renderReview(const QuizViewState& state);

  static void drawWrappedText(const String& text,
                              int16_t x,
                              int16_t y,
                              int16_t maxWidthPx,
                              uint8_t maxLines,
                              uint8_t textSize,
                              uint16_t fgColor,
                              uint16_t bgColor);

  QuizViewState lastState_;
  bool renderedOnce_ = false;
  bool wasTouching_ = false;
  uint32_t lastTouchMs_ = 0;
};

}  // namespace vkstudio
