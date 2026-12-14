#include "QuizEngine.h"
#include <esp_system.h>

namespace vkstudio {

bool QuizEngine::load(const QuizDefinition& def) {
  if (def.questions.empty()) return false;
  def_ = def;
  loaded_ = true;
  buildQuestionOrder();
  screen_ = QuizScreen::HOME;
  currentPos_ = 0;
  reviewPos_ = 0;
  score_ = 0;
  lastSelected_ = -1;
  lastCorrect_ = false;
  return true;
}

void QuizEngine::buildQuestionOrder() {
  const size_t available = def_.questions.size();
  size_t count = def_.settings.questionCount;
  if (count == 0 || count > available) {
    count = available;
  }

  std::vector<uint16_t> pool;
  pool.reserve(available);
  for (size_t i = 0; i < available; ++i) {
    pool.push_back(static_cast<uint16_t>(i));
  }

  // Mélange Fisher-Yates matériel sans répétition si ordre aléatoire
  if (def_.settings.randomOrder && pool.size() > 1) {
    for (size_t i = pool.size() - 1; i > 0; --i) {
      size_t j = static_cast<size_t>(esp_random() % (i + 1));
      uint16_t tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
  }

  order_.assign(pool.begin(), pool.begin() + static_cast<ptrdiff_t>(count));
  selectedAnswers_.assign(order_.size(), -1);
}

void QuizEngine::startNewGame() {
  if (!loaded_) return;
  buildQuestionOrder();
  currentPos_ = 0;
  reviewPos_ = 0;
  score_ = 0;
  lastSelected_ = -1;
  lastCorrect_ = false;
  screen_ = QuizScreen::QUESTION;
}

bool QuizEngine::submitAnswer(int8_t answerIndex) {
  if (!loaded_ || screen_ != QuizScreen::QUESTION) return false;
  if (answerIndex < 0 || answerIndex > 2) return false;
  const QuizQuestion* q = currentQuestion();
  if (!q) return false;

  lastSelected_ = answerIndex;
  lastCorrect_ = (static_cast<uint8_t>(answerIndex) == q->correctIndex);
  if (currentPos_ < selectedAnswers_.size()) {
    selectedAnswers_[currentPos_] = answerIndex;
  }
  if (lastCorrect_) {
    score_++;
  }

  if (def_.settings.feedbackImmediate) {
    screen_ = QuizScreen::RESULT;
  } else {
    // En mode correction finale, on enchaîne directement vers la question suivante ou la fin
    if (currentPos_ + 1 < order_.size()) {
      currentPos_++;
      lastSelected_ = -1;
      screen_ = QuizScreen::QUESTION;
    } else {
      screen_ = QuizScreen::SUMMARY;
    }
  }
  return true;
}

bool QuizEngine::nextStep() {
  if (!loaded_ || screen_ != QuizScreen::RESULT) return false;
  if (currentPos_ + 1 < order_.size()) {
    currentPos_++;
    lastSelected_ = -1;
    screen_ = QuizScreen::QUESTION;
  } else {
    screen_ = QuizScreen::SUMMARY;
  }
  return true;
}

void QuizEngine::openReview() {
  if (!loaded_ || order_.empty()) return;
  reviewPos_ = 0;
  screen_ = QuizScreen::REVIEW;
}

void QuizEngine::nextReview() {
  if (!loaded_ || screen_ != QuizScreen::REVIEW) return;
  if (reviewPos_ + 1 < order_.size()) {
    reviewPos_++;
  } else {
    screen_ = QuizScreen::SUMMARY;
  }
}

void QuizEngine::closeReview() {
  if (!loaded_) return;
  screen_ = QuizScreen::SUMMARY;
}

void QuizEngine::returnHome() {
  if (!loaded_) return;
  screen_ = QuizScreen::HOME;
}

uint8_t QuizEngine::successPercent() const {
  if (order_.empty()) return 0;
  return static_cast<uint8_t>((static_cast<uint32_t>(score_) * 100U + order_.size() / 2U) /
                              order_.size());
}

const QuizQuestion* QuizEngine::currentQuestion() const {
  if (!loaded_ || currentPos_ >= order_.size()) return nullptr;
  uint16_t idx = order_[currentPos_];
  if (idx >= def_.questions.size()) return nullptr;
  return &def_.questions[idx];
}

const QuizQuestion* QuizEngine::reviewQuestion() const {
  if (!loaded_ || reviewPos_ >= order_.size()) return nullptr;
  uint16_t idx = order_[reviewPos_];
  if (idx >= def_.questions.size()) return nullptr;
  return &def_.questions[idx];
}

int8_t QuizEngine::reviewSelectedAnswer() const {
  if (reviewPos_ >= selectedAnswers_.size()) return -1;
  return selectedAnswers_[reviewPos_];
}

bool QuizEngine::hasWrongAnswers() const {
  return score_ < order_.size();
}

bool QuizEngine::useEnglish() const {
  return def_.settings.language.startsWith("en");
}

}  // namespace vkstudio
