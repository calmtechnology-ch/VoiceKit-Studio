#include "QuizApplication.h"

namespace vkstudio {

void QuizApplication::bind(VoiceController* voiceController,
                           const HardwareCapabilities* hwCaps,
                           QuizAppCallbacks callbacks) {
  voiceController_ = voiceController;
  hwCaps_ = hwCaps;
  callbacks_ = std::move(callbacks);
}

bool QuizApplication::load(const String& rawJson,
                           String& outErrorCode,
                           String& outErrorMessage) {
  HardwareCapabilities defaultCaps;
  const HardwareCapabilities& caps = hwCaps_ ? *hwCaps_ : defaultCaps;
  ValidatedAppMeta meta;
  QuizDefinition def;
  if (!ApplicationValidator::validateRawJson(rawJson, caps, meta, &def, outErrorCode, outErrorMessage)) {
    return false;
  }
  if (meta.type != "quiz") {
    outErrorCode = "UNSUPPORTED_APP_TYPE";
    outErrorMessage = "Definition attendue de type 'quiz'.";
    return false;
  }
  if (!engine_.load(def)) {
    outErrorCode = "QUIZ_LOAD_FAILED";
    outErrorMessage = "Impossible d'initialiser le moteur de quiz.";
    return false;
  }
  return true;
}

bool QuizApplication::start() {
  if (!engine_.isLoaded()) return false;
  stopSpeechIfNeeded();
  running_ = true;
  view_.begin();
  engine_.returnHome();
  view_.render(buildViewState());
  return true;
}

void QuizApplication::stop() {
  stopSpeechIfNeeded();
  running_ = false;
}

void QuizApplication::handleEvent(const ApplicationEvent& ev) {
  if (!running_) return;
  if (ev.type == ApplicationEventType::STOP_REQUESTED) {
    stopSpeechIfNeeded();
    view_.invalidate();
  }
}

void QuizApplication::stopSpeechIfNeeded() {
  if (voiceController_ && (voiceController_->isSpeaking() || voiceController_->isBusy())) {
    voiceController_->triggerStop();
  }
}

void QuizApplication::speakCurrentQuestion() {
  if (!voiceController_ || !engine_.definition().settings.voiceEnabled) return;
  if (!voiceController_->isTtsAvailable()) return;
  const QuizQuestion* q = engine_.currentQuestion();
  if (!q) return;

  const bool en = engine_.useEnglish();
  String speech = en ? q->textEn : q->textFr;
  speech += en ? ". A: " : ". A : ";
  speech += en ? q->answersEn[0] : q->answersFr[0];
  speech += en ? ". B: " : ". B : ";
  speech += en ? q->answersEn[1] : q->answersFr[1];
  speech += en ? ". C: " : ". C : ";
  speech += en ? q->answersEn[2] : q->answersFr[2];
  speech += ".";

  voiceController_->speakText(speech);
}

void QuizApplication::speakResult() {
  if (!voiceController_ || !engine_.definition().settings.voiceEnabled) return;
  if (!voiceController_->isTtsAvailable()) return;
  const QuizQuestion* q = engine_.currentQuestion();
  if (!q) return;

  const bool en = engine_.useEnglish();
  String speech = engine_.lastAnswerCorrect()
                      ? (en ? "Correct! " : "Bonne reponse ! ")
                      : (en ? "Incorrect. " : "Mauvaise reponse. ");
  if (engine_.definition().settings.feedbackImmediate && q->correctIndex < 3) {
    speech += en ? "The correct answer is " : "La bonne reponse est ";
    speech += en ? q->answersEn[q->correctIndex] : q->answersFr[q->correctIndex];
    speech += ".";
  }
  voiceController_->speakText(speech);
}

void QuizApplication::speakSummary() {
  if (!voiceController_ || !engine_.definition().settings.voiceEnabled) return;
  if (!voiceController_->isTtsAvailable()) return;

  const bool en = engine_.useEnglish();
  String speech = en
                      ? ("Quiz complete! Your score is " + String(engine_.score()) + " out of " +
                         String(engine_.totalQuestions()) + ".")
                      : ("Quiz termine ! Votre score est de " + String(engine_.score()) + " sur " +
                         String(engine_.totalQuestions()) + ".");
  voiceController_->speakText(speech);
}

void QuizApplication::emitQuizProgress() {
  if (!callbacks_.onEmitEvent) return;
  const QuizQuestion* q = engine_.currentQuestion();
  callbacks_.onEmitEvent("quiz_progress", [this, q](JsonObject d) {
    d["appId"] = id();
    d["questionIndex"] = engine_.currentPosition();
    d["totalQuestions"] = engine_.totalQuestions();
    d["score"] = engine_.score();
    if (q) d["questionId"] = q->id;
  });
}

void QuizApplication::emitQuizAnswer(int8_t selectedIndex, bool correct) {
  if (!callbacks_.onEmitEvent) return;
  const QuizQuestion* q = engine_.currentQuestion();
  callbacks_.onEmitEvent("quiz_answer", [this, q, selectedIndex, correct](JsonObject d) {
    d["appId"] = id();
    d["questionIndex"] = engine_.currentPosition();
    d["selectedIndex"] = selectedIndex;
    d["correct"] = correct;
    d["score"] = engine_.score();
    d["totalQuestions"] = engine_.totalQuestions();
    if (q) {
      d["questionId"] = q->id;
      d["correctIndex"] = q->correctIndex;
    }
  });
}

void QuizApplication::emitQuizCompleted() {
  if (!callbacks_.onEmitEvent) return;
  callbacks_.onEmitEvent("quiz_completed", [this](JsonObject d) {
    d["appId"] = id();
    d["score"] = engine_.score();
    d["totalQuestions"] = engine_.totalQuestions();
    d["percent"] = engine_.successPercent();
    d["topic"] = engine_.definition().settings.topic;
  });
}

QuizViewState QuizApplication::buildViewState() const {
  QuizViewState st;
  st.screen = engine_.screen();
  st.english = engine_.useEnglish();
  st.voiceEnabled = engine_.definition().settings.voiceEnabled;
  st.ttsAvailable = voiceController_ ? voiceController_->isTtsAvailable() : false;
  st.isSpeaking = voiceController_ ? voiceController_->isSpeaking() : false;
  st.feedbackImmediate = engine_.definition().settings.feedbackImmediate;
  st.isPreview = isPreview_;
  st.currentPosition = engine_.currentPosition();
  st.totalQuestions = engine_.totalQuestions();
  st.score = engine_.score();
  st.successPercent = engine_.successPercent();
  st.reviewIndex = engine_.reviewIndex();
  st.lastSelected = engine_.lastSelectedAnswer();
  st.lastCorrect = engine_.lastAnswerCorrect();
  st.quizName = st.english ? engine_.definition().nameEn : engine_.definition().nameFr;
  st.topic = engine_.definition().settings.topic;

  const QuizQuestion* q = (st.screen == QuizScreen::REVIEW) ? engine_.reviewQuestion() : engine_.currentQuestion();
  if (q) {
    st.questionText = st.english ? q->textEn : q->textFr;
    for (int i = 0; i < 3; ++i) {
      st.answers[i] = st.english ? q->answersEn[i] : q->answersFr[i];
    }
    st.correctIndex = q->correctIndex;
  }
  if (st.screen == QuizScreen::REVIEW) {
    st.lastSelected = engine_.reviewSelectedAnswer();
  }
  return st;
}

void QuizApplication::update() {
  if (!running_) return;

  QuizViewState st = buildViewState();
  QuizUiAction action = view_.pollTouch(st);

  switch (action) {
    case QuizUiAction::START:
    case QuizUiAction::REPLAY_GAME:
      stopSpeechIfNeeded();
      engine_.startNewGame();
      emitQuizProgress();
      speakCurrentQuestion();
      break;

    case QuizUiAction::ANSWER_A:
    case QuizUiAction::ANSWER_B:
    case QuizUiAction::ANSWER_C: {
      stopSpeechIfNeeded();
      int8_t idx = (action == QuizUiAction::ANSWER_A) ? 0
                 : (action == QuizUiAction::ANSWER_B) ? 1 : 2;
      const QuizScreen prevScreen = engine_.screen();
      (void)prevScreen;
      const QuizQuestion* qBefore = engine_.currentQuestion();
      const bool wasCorrect = qBefore && (static_cast<uint8_t>(idx) == qBefore->correctIndex);
      if (engine_.submitAnswer(idx)) {
        emitQuizAnswer(idx, wasCorrect);
        if (engine_.screen() == QuizScreen::RESULT) {
          speakResult();
        } else if (engine_.screen() == QuizScreen::QUESTION) {
          emitQuizProgress();
          speakCurrentQuestion();
        } else if (engine_.screen() == QuizScreen::SUMMARY) {
          emitQuizCompleted();
          speakSummary();
        }
      }
      break;
    }

    case QuizUiAction::NEXT:
      stopSpeechIfNeeded();
      if (engine_.nextStep()) {
        if (engine_.screen() == QuizScreen::QUESTION) {
          emitQuizProgress();
          speakCurrentQuestion();
        } else if (engine_.screen() == QuizScreen::SUMMARY) {
          emitQuizCompleted();
          speakSummary();
        }
      }
      break;

    case QuizUiAction::REPLAY_AUDIO:
      speakCurrentQuestion();
      break;

    case QuizUiAction::STOP_AUDIO:
      stopSpeechIfNeeded();
      break;

    case QuizUiAction::OPEN_REVIEW:
      stopSpeechIfNeeded();
      engine_.openReview();
      break;

    case QuizUiAction::NEXT_REVIEW:
      engine_.nextReview();
      break;

    case QuizUiAction::CLOSE_REVIEW:
      engine_.closeReview();
      break;

    case QuizUiAction::RETURN_ASSISTANT:
      stopSpeechIfNeeded();
      if (callbacks_.onReturnToAssistant) {
        callbacks_.onReturnToAssistant();
      }
      return;

    case QuizUiAction::NONE:
    default:
      break;
  }

  view_.render(buildViewState());
}

void QuizApplication::writeStatusJson(JsonObject obj) const {
  obj["running"] = running_;
  obj["preview"] = isPreview_;
  obj["topic"] = engine_.definition().settings.topic;
  obj["questionIndex"] = engine_.currentPosition();
  obj["totalQuestions"] = engine_.totalQuestions();
  obj["score"] = engine_.score();
  obj["percent"] = engine_.successPercent();
  obj["voiceEnabled"] = engine_.definition().settings.voiceEnabled;
  obj["ttsAvailable"] = voiceController_ ? voiceController_->isTtsAvailable() : false;
  switch (engine_.screen()) {
    case QuizScreen::HOME: obj["screen"] = "HOME"; break;
    case QuizScreen::QUESTION: obj["screen"] = "QUESTION"; break;
    case QuizScreen::RESULT: obj["screen"] = "RESULT"; break;
    case QuizScreen::SUMMARY: obj["screen"] = "SUMMARY"; break;
    case QuizScreen::REVIEW: obj["screen"] = "REVIEW"; break;
  }
}

void QuizApplication::writeConfigJson(JsonObject obj) const {
  const QuizSettings& s = engine_.definition().settings;
  obj["topic"] = s.topic;
  obj["questionCount"] = s.questionCount;
  obj["language"] = s.language;
  obj["voiceEnabled"] = s.voiceEnabled;
  obj["randomOrder"] = s.randomOrder;
  obj["feedback"] = s.feedbackImmediate ? "immediate" : "final";
  obj["availableQuestions"] = static_cast<uint32_t>(engine_.definition().questions.size());
}

}  // namespace vkstudio
