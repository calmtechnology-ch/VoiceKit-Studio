#include "InteractiveDemoController.h"
#include <M5Unified.h>

namespace vkstudio {

namespace {

constexpr uint32_t kMinSttDurationMs = 3000;
constexpr uint32_t kMaxSttDurationMs = 30000;
constexpr uint32_t kDefaultSttDurationMs = 10000;
constexpr uint32_t kFinalTranscriptTimeoutMs = 6500;
constexpr uint32_t kLevelEmitIntervalMs = 150;
constexpr uint32_t kRmsBarDrawIntervalMs = 100;

constexpr uint16_t kColorBg = 0x0842;
constexpr uint16_t kColorCard = 0x10A4;
constexpr uint16_t kColorAccent = 0xB7E0;  // Yellow-green Studio accent
constexpr uint16_t kColorListen = 0xE186;
constexpr uint16_t kColorTranscribe = 0x05BF;
constexpr uint16_t kColorOk = 0x2689;

void drawWrappedText(const String& text, int x, int y, int maxWidth, int maxLines, uint16_t color, uint16_t bg) {
  M5.Display.setTextDatum(TL_DATUM);
  M5.Display.setFont(&fonts::Font2);
  M5.Display.setTextColor(color, bg);

  String remaining = text;
  remaining.trim();
  int lineIdx = 0;
  const int lineH = 18;

  while (!remaining.isEmpty() && lineIdx < maxLines) {
    int cut = remaining.length();
    if (M5.Display.textWidth(remaining) > maxWidth) {
      cut = 0;
      int lastSpace = -1;
      for (int i = 1; i <= (int)remaining.length(); ++i) {
        if (remaining[i - 1] == ' ') lastSpace = i - 1;
        if (M5.Display.textWidth(remaining.substring(0, i)) > maxWidth) {
          cut = (lastSpace > 0) ? lastSpace : (i - 1);
          break;
        }
      }
      if (cut <= 0) cut = 1;
    }
    String line = remaining.substring(0, cut);
    line.trim();
    if (lineIdx == maxLines - 1 && cut < (int)remaining.length()) {
      if (line.length() > 3) {
        line = line.substring(0, line.length() - 3) + "...";
      }
    }
    M5.Display.drawString(line, x, y + lineIdx * lineH);
    remaining = remaining.substring(cut);
    remaining.trim();
    lineIdx++;
  }
}

}  // namespace

void InteractiveDemoController::begin(VoiceController* voiceController,
                                      DisplayUI* displayUi,
                                      InteractiveDemoCallbacks callbacks) {
  voiceController_ = voiceController;
  displayUi_ = displayUi;
  callbacks_ = std::move(callbacks);
}

bool InteractiveDemoController::isEnglish() const {
  return callbacks_.isEnglish ? callbacks_.isEnglish() : false;
}

void InteractiveDemoController::emitEvent(const char* name, std::function<void(JsonObject)> fillData) {
  if (callbacks_.onEmitEvent) {
    callbacks_.onEmitEvent(name, std::move(fillData));
  }
}

bool InteractiveDemoController::startStt(uint32_t maxDurationMs,
                                         DemoCaptureMode mode,
                                         String& outErrorCode,
                                         String& outErrorMessage) {
  if (!voiceController_) {
    outErrorCode = "NOT_INITIALIZED";
    outErrorMessage = "Voice controller unavailable.";
    return false;
  }
  if (mode == DemoCaptureMode::NONE) {
    mode = DemoCaptureMode::STT_ONLY;
  }
  if (maxDurationMs < kMinSttDurationMs || maxDurationMs > kMaxSttDurationMs) {
    maxDurationMs = kDefaultSttDurationMs;
  }

  // Stop any previous activity cleanly before starting a new demo capture
  if (voiceController_->isBusy()) {
    voiceController_->triggerStop();
  }

  voiceController_->setTemporaryMicTimeoutMs(maxDurationMs);

  captureMode_ = mode;
  maxDurationMs_ = maxDurationMs;
  captureStartedMs_ = millis();
  processingStartedMs_ = 0;
  lastLevelEmitMs_ = 0;
  lastRmsBarDrawMs_ = 0;
  peakRms_ = 0;
  waitingForFinal_ = false;
  interimText_ = "";
  finalText_ = "";
  statusMessage_ = isEnglish() ? "Listening on CoreS3 microphone..." : "Ecoute sur le micro du CoreS3...";

  if (!voiceController_->startCapture(outErrorCode, outErrorMessage)) {
    captureMode_ = DemoCaptureMode::NONE;
    voiceController_->restoreMicTimeoutMs();
    return false;
  }

  displayActive_ = true;
  sttUiDirty_ = true;
  renderSttScreen();
  return true;
}

bool InteractiveDemoController::stopStt(String& outErrorCode, String& outErrorMessage) {
  if (!voiceController_ || captureMode_ == DemoCaptureMode::NONE) {
    outErrorCode = "INVALID_STATE";
    outErrorMessage = "No active STT capture.";
    return false;
  }
  if (!voiceController_->isListening()) {
    outErrorCode = "INVALID_STATE";
    outErrorMessage = "Microphone is not listening.";
    return false;
  }
  return voiceController_->finishCapture(outErrorCode, outErrorMessage);
}

void InteractiveDemoController::cancelStt() {
  if (!voiceController_) return;
  DemoCaptureMode prev = captureMode_;
  captureMode_ = DemoCaptureMode::NONE;
  waitingForFinal_ = false;
  voiceController_->restoreMicTimeoutMs();
  voiceController_->cancelCapture();
  statusMessage_ = isEnglish() ? "Cancelled" : "Annule";
  if (prev != DemoCaptureMode::NONE) {
    const char* modeStr = (prev == DemoCaptureMode::VOICE_COMMAND) ? "voice_command" : "stt";
    emitEvent("stt_result", [modeStr](JsonObject d) {
      d["accepted"] = false;
      d["reason"] = "CANCELLED";
      d["mode"] = modeStr;
      d["transcript"] = "";
    });
  }
  if (displayActive_) {
    sttUiDirty_ = true;
  }
}

void InteractiveDemoController::exitDemo() {
  if (captureMode_ != DemoCaptureMode::NONE) {
    captureMode_ = DemoCaptureMode::NONE;
    waitingForFinal_ = false;
    if (voiceController_) {
      voiceController_->restoreMicTimeoutMs();
      voiceController_->cancelCapture();
    }
  }
  if (displayActive_) {
    displayActive_ = false;
    if (displayUi_) {
      displayUi_->invalidate();
    }
  }
}

void InteractiveDemoController::handleStop() {
  if (captureMode_ != DemoCaptureMode::NONE) {
    cancelStt();
  }
}

void InteractiveDemoController::onDisplayOverlayDismissed() {
  if (displayActive_) {
    sttUiDirty_ = true;
  }
}

void InteractiveDemoController::onCaptureProcessingStarted() {
  if (captureMode_ == DemoCaptureMode::NONE) return;
  waitingForFinal_ = true;
  processingStartedMs_ = millis();
  statusMessage_ = isEnglish() ? "Transcribing..." : "Transcription en cours...";
  sttUiDirty_ = true;
}

void InteractiveDemoController::onSilenceDetected(const String& reason) {
  if (captureMode_ == DemoCaptureMode::NONE) return;
  finalizeSttFailure("SILENCE", reason.isEmpty() ? "Silence detected" : reason);
}

bool InteractiveDemoController::shouldSuppressAiSpeech() const {
  return captureMode_ != DemoCaptureMode::NONE;
}

void InteractiveDemoController::onTranscriptReceived(const String& text, bool isFinal) {
  if (captureMode_ == DemoCaptureMode::NONE) return;
  String trimmed = text;
  trimmed.trim();
  if (trimmed.isEmpty()) return;

  const char* modeStr = (captureMode_ == DemoCaptureMode::VOICE_COMMAND) ? "voice_command" : "stt";

  if (!isFinal) {
    interimText_ = trimmed;
    sttUiDirty_ = true;
    emitEvent("stt_transcription", [trimmed, modeStr](JsonObject d) {
      d["text"] = trimmed;
      d["isFinal"] = false;
      d["mode"] = modeStr;
    });
    return;
  }

  finalizeSttSuccess(trimmed);
}

void InteractiveDemoController::finalizeSttSuccess(const String& transcript) {
  DemoCaptureMode mode = captureMode_;
  captureMode_ = DemoCaptureMode::NONE;
  waitingForFinal_ = false;

  if (voiceController_) {
    voiceController_->restoreMicTimeoutMs();
    // Stop any AI conversational reply so pure STT and Voice Commands stay deterministic
    voiceController_->triggerStop();
  }

  uint32_t durationMs = millis() - captureStartedMs_;
  finalText_ = transcript;
  interimText_ = "";
  statusMessage_ = isEnglish() ? "Transcription ready" : "Transcription terminee";

  const char* modeStr = (mode == DemoCaptureMode::VOICE_COMMAND) ? "voice_command" : "stt";
  emitEvent("stt_result", [transcript, modeStr, durationMs, this](JsonObject d) {
    d["accepted"] = true;
    d["reason"] = "OK";
    d["mode"] = modeStr;
    d["transcript"] = transcript;
    d["durationMs"] = durationMs;
    d["rmsPeak"] = peakRms_;
  });

  if (mode == DemoCaptureMode::VOICE_COMMAND) {
    LocalCommandMatch match = matchVoiceCommand(transcript);
    if (!match.recognized) {
      statusMessage_ = isEnglish() ? "Unknown command" : "Commande non reconnue";
      renderSttScreen();
      emitEvent("voice_command_result", [transcript, this](JsonObject d) {
        d["transcript"] = transcript;
        d["recognized"] = false;
        d["command"] = "";
        d["param"] = "";
        d["executed"] = false;
        d["result"] = "";
        d["error"] = isEnglish() ? "Unknown voice command." : "Commande vocale non reconnue.";
      });
    } else {
      LocalCommandExecResult execRes = executeLocalCommand(match.command, match.param, isEnglish());
      emitEvent("voice_command_result", [transcript, &execRes](JsonObject d) {
        d["transcript"] = transcript;
        d["recognized"] = true;
        d["command"] = execRes.command;
        d["param"] = execRes.param;
        d["executed"] = execRes.executed;
        d["result"] = execRes.resultText;
        d["error"] = execRes.errorMessage;
      });
    }
  } else {
    sttUiDirty_ = true;
    renderSttScreen();
  }
}

void InteractiveDemoController::finalizeSttFailure(const char* reason, const String& message) {
  DemoCaptureMode mode = captureMode_;
  captureMode_ = DemoCaptureMode::NONE;
  waitingForFinal_ = false;

  if (voiceController_) {
    voiceController_->restoreMicTimeoutMs();
  }

  uint32_t durationMs = millis() - captureStartedMs_;
  statusMessage_ = (strcmp(reason, "SILENCE") == 0)
                       ? (isEnglish() ? "No speech detected (silence)" : "Aucune parole detectee (silence)")
                       : message;
  sttUiDirty_ = true;
  renderSttScreen();

  const char* modeStr = (mode == DemoCaptureMode::VOICE_COMMAND) ? "voice_command" : "stt";
  emitEvent("stt_result", [reason, message, modeStr, durationMs, this](JsonObject d) {
    d["accepted"] = false;
    d["reason"] = reason;
    d["message"] = message;
    d["mode"] = modeStr;
    d["transcript"] = "";
    d["durationMs"] = durationMs;
    d["rmsPeak"] = peakRms_;
  });

  if (mode == DemoCaptureMode::VOICE_COMMAND) {
    emitEvent("voice_command_result", [reason, message](JsonObject d) {
      d["transcript"] = "";
      d["recognized"] = false;
      d["command"] = "";
      d["param"] = "";
      d["executed"] = false;
      d["result"] = "";
      d["error"] = (strcmp(reason, "SILENCE") == 0) ? "SILENCE" : message;
    });
  }
}

void InteractiveDemoController::update() {
  if (!voiceController_) return;

  const uint32_t now = millis();

  if (captureMode_ != DemoCaptureMode::NONE) {
    const uint32_t rms = voiceController_->getMicAudioLevel();
    if (rms > peakRms_) peakRms_ = rms;

    if (voiceController_->isListening()) {
      const uint32_t elapsed = now - captureStartedMs_;
      if (now - lastLevelEmitMs_ >= kLevelEmitIntervalMs) {
        lastLevelEmitMs_ = now;
        uint32_t pct = (rms * 100) / 3000;
        if (pct > 100) pct = 100;
        emitEvent("stt_level", [rms, pct, elapsed, this](JsonObject d) {
          d["rms"] = rms;
          d["levelPercent"] = pct;
          d["elapsedMs"] = elapsed;
          d["maxDurationMs"] = maxDurationMs_;
        });
      }
      if (displayActive_ && now - lastRmsBarDrawMs_ >= kRmsBarDrawIntervalMs) {
        lastRmsBarDrawMs_ = now;
        int barW = (int)((rms > 3000 ? 3000 : rms) * 280 / 3000);
        M5.Display.startWrite();
        M5.Display.fillRect(20, 210, barW, 8, kColorAccent);
        if (barW < 280) {
          M5.Display.fillRect(20 + barW, 210, 280 - barW, 8, 0x2104);
        }
        M5.Display.endWrite();
      }
      // Enforce maxDurationMs locally as a safeguard
      if (elapsed >= maxDurationMs_) {
        String errCode, errMsg;
        voiceController_->finishCapture(errCode, errMsg);
      }
    } else if (waitingForFinal_) {
      // If AI started speaking or timeout expired while we already have interim text, finalize with it
      if (voiceController_->isSpeaking()) {
        if (!interimText_.isEmpty()) {
          finalizeSttSuccess(interimText_);
        } else {
          voiceController_->triggerStop();
          finalizeSttFailure("NO_TRANSCRIPT",
                             isEnglish() ? "No transcription received." : "Aucune transcription recue.");
        }
      } else if (processingStartedMs_ > 0 && (now - processingStartedMs_) >= kFinalTranscriptTimeoutMs) {
        if (!interimText_.isEmpty()) {
          finalizeSttSuccess(interimText_);
        } else {
          finalizeSttFailure("TIMEOUT",
                             isEnglish() ? "Transcription timed out." : "Delai de transcription depasse.");
        }
      }
    }
  }

  if (displayActive_ && sttUiDirty_) {
    renderSttScreen();
  }
}

void InteractiveDemoController::renderSttScreen() {
  sttUiDirty_ = false;
  const bool en = isEnglish();
  const bool isCmd = (captureMode_ == DemoCaptureMode::VOICE_COMMAND);

  M5.Display.startWrite();
  M5.Display.fillScreen(kColorBg);

  // Header bar
  M5.Display.fillRect(0, 0, 320, 32, 0x1082);
  M5.Display.setFont(&fonts::Font2);
  M5.Display.setTextDatum(ML_DATUM);
  M5.Display.setTextColor(kColorAccent, 0x1082);
  const char* title = isCmd ? (en ? "Voice Commands" : "Commandes vocales")
                            : (en ? "Speech to Text (STT)" : "Dictee vocale (STT)");
  M5.Display.drawString(title, 12, 16);

  // Status badge
  uint16_t badgeCol = kColorOk;
  const char* badgeLabel = en ? "READY" : "PRET";
  if (captureMode_ != DemoCaptureMode::NONE && voiceController_ && voiceController_->isListening()) {
    badgeCol = kColorListen;
    badgeLabel = en ? "LISTENING" : "ECOUTE";
  } else if (waitingForFinal_) {
    badgeCol = kColorTranscribe;
    badgeLabel = en ? "TRANSCRIBING" : "TRANSCRIPTION";
  }
  M5.Display.fillRoundRect(205, 5, 105, 22, 6, badgeCol);
  M5.Display.setTextDatum(MC_DATUM);
  M5.Display.setTextColor(TFT_BLACK, badgeCol);
  M5.Display.drawString(badgeLabel, 257, 16);

  // Main text box
  M5.Display.fillRoundRect(12, 42, 296, 152, 8, kColorCard);
  M5.Display.drawRoundRect(12, 42, 296, 152, 8, 0x39E7);

  if (!finalText_.isEmpty()) {
    drawWrappedText(finalText_, 22, 54, 276, 7, TFT_WHITE, kColorCard);
  } else if (!interimText_.isEmpty()) {
    drawWrappedText(interimText_, 22, 54, 276, 7, kColorAccent, kColorCard);
  } else {
    drawWrappedText(statusMessage_, 22, 54, 276, 5, 0xCE79, kColorCard);
  }

  // Bottom audio bar track
  M5.Display.fillRect(20, 210, 280, 8, 0x2104);
  M5.Display.endWrite();
}

void InteractiveDemoController::renderCommandBanner(const String& text, uint16_t bgColor, uint16_t fgColor) {
  M5.Display.fillRect(0, 208, 320, 32, bgColor);
  M5.Display.setFont(&fonts::Font2);
  M5.Display.setTextDatum(MC_DATUM);
  M5.Display.setTextColor(fgColor, bgColor);
  M5.Display.drawString(text, 160, 224);
}

String InteractiveDemoController::normalizeForMatching(const String& input) {
  String s = input;
  s.toLowerCase();
  // Normalize common French accented UTF-8 sequences to ASCII for robust matching
  s.replace("\xC3\xA9", "e");  // é
  s.replace("\xC3\xA8", "e");  // è
  s.replace("\xC3\xAA", "e");  // ê
  s.replace("\xC3\xAB", "e");  // ë
  s.replace("\xC3\xA0", "a");  // à
  s.replace("\xC3\xA2", "a");  // â
  s.replace("\xC3\xA7", "c");  // ç
  s.replace("\xC3\xAE", "i");  // î
  s.replace("\xC3\xAF", "i");  // ï
  s.replace("\xC3\xB4", "o");  // ô
  s.replace("\xC3\xB9", "u");  // ù
  s.replace("\xC3\xBB", "u");  // û
  s.trim();
  return s;
}

LocalCommandMatch InteractiveDemoController::matchVoiceCommand(const String& transcript) {
  LocalCommandMatch out;
  String s = normalizeForMatching(transcript);
  if (s.isEmpty()) return out;

  // 1. Screen colors (closed allow-list: red, blue, green)
  if (s.indexOf("rouge") >= 0 || s.indexOf("red") >= 0) {
    out.recognized = true;
    out.command = "set_screen_color";
    out.param = "red";
    return out;
  }
  if (s.indexOf("bleu") >= 0 || s.indexOf("blue") >= 0) {
    out.recognized = true;
    out.command = "set_screen_color";
    out.param = "blue";
    return out;
  }
  if (s.indexOf("vert") >= 0 || s.indexOf("green") >= 0) {
    out.recognized = true;
    out.command = "set_screen_color";
    out.param = "green";
    return out;
  }

  // 2. Shapes (closed allow-list: circle, square)
  if (s.indexOf("cercle") >= 0 || s.indexOf("rond") >= 0 || s.indexOf("circle") >= 0) {
    out.recognized = true;
    out.command = "draw_shape";
    out.param = "circle";
    return out;
  }
  if (s.indexOf("carre") >= 0 || s.indexOf("square") >= 0) {
    out.recognized = true;
    out.command = "draw_shape";
    out.param = "square";
    return out;
  }

  // 3. Clear screen
  if (s.indexOf("efface") >= 0 || s.indexOf("clear") >= 0 || s.indexOf("nettoie") >= 0) {
    out.recognized = true;
    out.command = "clear_screen";
    out.param = "";
    return out;
  }

  // 4. Volume up / down
  if (s.indexOf("volume") >= 0 || s.indexOf("son") >= 0 || s.indexOf("sound") >= 0) {
    if (s.indexOf("augmente") >= 0 || s.indexOf("monte") >= 0 || s.indexOf("plus") >= 0 ||
        s.indexOf("increase") >= 0 || s.indexOf("up") >= 0 || s.indexOf("louder") >= 0) {
      out.recognized = true;
      out.command = "adjust_volume";
      out.param = "up";
      return out;
    }
    if (s.indexOf("diminue") >= 0 || s.indexOf("baisse") >= 0 || s.indexOf("moins") >= 0 ||
        s.indexOf("decrease") >= 0 || s.indexOf("down") >= 0 || s.indexOf("lower") >= 0 ||
        s.indexOf("quieter") >= 0) {
      out.recognized = true;
      out.command = "adjust_volume";
      out.param = "down";
      return out;
    }
  }

  return out;
}

LocalCommandExecResult InteractiveDemoController::executeLocalCommand(const String& command,
                                                                      const String& param,
                                                                      bool english) {
  LocalCommandExecResult res;
  res.command = command;
  res.param = param;

  // Strict closed allow-list of CoreS3 local hardware commands (no arbitrary code execution)
  if (command == "set_screen_color") {
    uint16_t color = TFT_BLACK;
    String labelFr, labelEn;
    if (param == "red") {
      color = TFT_RED;
      labelFr = "Ecran rouge affiche.";
      labelEn = "Red screen displayed.";
    } else if (param == "blue") {
      color = TFT_BLUE;
      labelFr = "Ecran bleu affiche.";
      labelEn = "Blue screen displayed.";
    } else if (param == "green") {
      color = TFT_DARKGREEN;
      labelFr = "Ecran vert affiche.";
      labelEn = "Green screen displayed.";
    } else {
      res.errorCode = "INVALID_PARAM";
      res.errorMessage = "Unsupported color parameter (red, blue, green only).";
      return res;
    }

    displayActive_ = true;
    M5.Display.startWrite();
    M5.Display.fillScreen(color);
    renderCommandBanner(english ? labelEn : labelFr, 0x0000, TFT_WHITE);
    M5.Display.endWrite();

    res.executed = true;
    res.resultText = english ? labelEn : labelFr;
    return res;
  }

  if (command == "draw_shape") {
    if (param != "circle" && param != "square") {
      res.errorCode = "INVALID_PARAM";
      res.errorMessage = "Unsupported shape parameter (circle or square only).";
      return res;
    }

    displayActive_ = true;
    M5.Display.startWrite();
    M5.Display.fillScreen(kColorBg);
    if (param == "circle") {
      M5.Display.fillCircle(160, 104, 64, kColorAccent);
      M5.Display.drawCircle(160, 104, 68, TFT_WHITE);
      renderCommandBanner(english ? "Circle displayed" : "Cercle affiche", 0x1082, kColorAccent);
      res.resultText = english ? "Circle displayed." : "Cercle affiche.";
    } else {
      M5.Display.fillRect(96, 40, 128, 128, kColorAccent);
      M5.Display.drawRect(92, 36, 136, 136, TFT_WHITE);
      renderCommandBanner(english ? "Square displayed" : "Carre affiche", 0x1082, kColorAccent);
      res.resultText = english ? "Square displayed." : "Carre affiche.";
    }
    M5.Display.endWrite();

    res.executed = true;
    return res;
  }

  if (command == "clear_screen") {
    displayActive_ = true;
    M5.Display.startWrite();
    M5.Display.fillScreen(TFT_BLACK);
    renderCommandBanner(english ? "Screen cleared" : "Ecran efface", 0x1082, TFT_LIGHTGREY);
    M5.Display.endWrite();

    res.executed = true;
    res.resultText = english ? "Screen cleared." : "Ecran efface.";
    return res;
  }

  if (command == "adjust_volume") {
    if (param != "up" && param != "down") {
      res.errorCode = "INVALID_PARAM";
      res.errorMessage = "Unsupported volume parameter (up or down only).";
      return res;
    }
    if (!voiceController_) {
      res.errorCode = "NOT_INITIALIZED";
      res.errorMessage = "Voice controller unavailable.";
      return res;
    }

    int8_t delta = (param == "up") ? 15 : -15;
    uint8_t newVol = voiceController_->adjustVolumeStep(delta);

    displayActive_ = true;
    M5.Display.startWrite();
    M5.Display.fillScreen(kColorBg);
    M5.Display.setFont(&fonts::Font4);
    M5.Display.setTextDatum(MC_DATUM);
    M5.Display.setTextColor(kColorAccent, kColorBg);
    M5.Display.drawString(String(newVol) + " %", 160, 86);

    int barW = (int)(newVol * 240 / 100);
    M5.Display.fillRoundRect(40, 130, 240, 18, 6, 0x2104);
    if (barW > 0) {
      M5.Display.fillRoundRect(40, 130, barW, 18, 6, kColorAccent);
    }

    String msg = english ? ("Volume set to " + String(newVol) + "%")
                         : ("Volume regle a " + String(newVol) + " %");
    renderCommandBanner(msg, 0x1082, TFT_WHITE);
    M5.Display.endWrite();

    res.executed = true;
    res.resultText = msg;
    return res;
  }

  res.errorCode = "UNKNOWN_LOCAL_COMMAND";
  res.errorMessage = "Command not in closed allow-list.";
  return res;
}

}  // namespace vkstudio
