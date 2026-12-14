#pragma once

#include <Arduino.h>
#include <stdint.h>
#include <vector>
#include "ApplicationTypes.h"

namespace vkstudio {

enum class QuizScreen : uint8_t {
  HOME = 0,
  QUESTION,
  RESULT,
  SUMMARY,
  REVIEW
};

class QuizEngine {
 public:
  bool load(const QuizDefinition& def);
  void startNewGame();
  bool submitAnswer(int8_t answerIndex);
  bool nextStep();
  void openReview();
  void nextReview();
  void closeReview();
  void returnHome();

  bool isLoaded() const { return loaded_; }
  const QuizDefinition& definition() const { return def_; }
  QuizScreen screen() const { return screen_; }

  uint16_t totalQuestions() const { return static_cast<uint16_t>(order_.size()); }
  uint16_t currentPosition() const { return currentPos_; }
  uint16_t score() const { return score_; }
  uint8_t successPercent() const;

  const QuizQuestion* currentQuestion() const;
  const QuizQuestion* reviewQuestion() const;
  uint16_t reviewIndex() const { return reviewPos_; }
  int8_t reviewSelectedAnswer() const;

  int8_t lastSelectedAnswer() const { return lastSelected_; }
  bool lastAnswerCorrect() const { return lastCorrect_; }
  bool hasWrongAnswers() const;
  bool useEnglish() const;

 private:
  void buildQuestionOrder();

  QuizDefinition def_;
  bool loaded_ = false;
  QuizScreen screen_ = QuizScreen::HOME;

  std::vector<uint16_t> order_;
  std::vector<int8_t> selectedAnswers_;
  uint16_t currentPos_ = 0;
  uint16_t reviewPos_ = 0;
  uint16_t score_ = 0;
  int8_t lastSelected_ = -1;
  bool lastCorrect_ = false;
};

}  // namespace vkstudio
