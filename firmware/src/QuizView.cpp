#include "QuizView.h"
#include <M5Unified.h>
#include <vector>

namespace vkstudio {

namespace {

constexpr uint16_t kColorBg = 0xF7BE;         // #F1F5F9
constexpr uint16_t kColorCard = 0xFFFF;       // #FFFFFF
constexpr uint16_t kColorBorder = 0xDEFB;     // #CBD5E1
constexpr uint16_t kColorText = 0x10A3;       // #0F172A
constexpr uint16_t kColorMuted = 0x6B6D;      // #64748B
constexpr uint16_t kColorPrimary = 0x233D;    // #2563EB
constexpr uint16_t kColorTurquoise = 0x0596;  // #00B4B4
constexpr uint16_t kColorGreen = 0x154A;      // #16A34A
constexpr uint16_t kColorOrange = 0xEC61;     // #EA580C
constexpr uint16_t kColorRed = 0xD945;        // #DC2626
constexpr uint16_t kColorBtnBg = 0xEF7D;      // #E2E8F0

struct Rect {
  int16_t x;
  int16_t y;
  int16_t w;
  int16_t h;
};

bool hit(int16_t tx, int16_t ty, const Rect& r) {
  return tx >= r.x && tx <= (r.x + r.w) && ty >= r.y && ty <= (r.y + r.h);
}

// Géométrie 320x240 paysage
constexpr Rect kHomeBackBtn = {236, 10, 74, 30};
constexpr Rect kHomeStartBtn = {12, 166, 296, 62};

constexpr Rect kQTopRightBtn = {236, 6, 74, 28};
constexpr Rect kQAnsBtns[3] = {
    {12, 114, 296, 36},
    {12, 154, 296, 36},
    {12, 194, 296, 36},
};

constexpr Rect kResStopBtn = {12, 174, 100, 54};
constexpr Rect kResNextWithStopBtn = {120, 174, 188, 54};
constexpr Rect kResNextFullBtn = {12, 174, 296, 54};

constexpr Rect kSumReviewBtn = {12, 134, 296, 34};
constexpr Rect kSumReplayBtn = {12, 176, 144, 52};
constexpr Rect kSumBackBtn = {164, 176, 144, 52};

constexpr Rect kRevCloseBtn = {12, 182, 120, 46};
constexpr Rect kRevNextBtn = {140, 182, 168, 46};

}  // namespace

String QuizView::toDisplayAscii(const String& utf8) {
  String out;
  out.reserve(utf8.length());
  const size_t len = utf8.length();
  for (size_t i = 0; i < len; ++i) {
    uint8_t c = static_cast<uint8_t>(utf8[i]);
    if (c < 0x80) {
      out += static_cast<char>(c);
    } else if (c == 0xC3 && i + 1 < len) {
      uint8_t n = static_cast<uint8_t>(utf8[++i]);
      switch (n) {
        case 0xA0: case 0xA1: case 0xA2: case 0xA4: out += 'a'; break;
        case 0x80: case 0x81: case 0x82: case 0x84: out += 'A'; break;
        case 0xA7: out += 'c'; break;
        case 0x87: out += 'C'; break;
        case 0xA8: case 0xA9: case 0xAA: case 0xAB: out += 'e'; break;
        case 0x88: case 0x89: case 0x8A: case 0x8B: out += 'E'; break;
        case 0xAC: case 0xAD: case 0xAE: case 0xAF: out += 'i'; break;
        case 0x8C: case 0x8D: case 0x8E: case 0x8F: out += 'I'; break;
        case 0xB2: case 0xB3: case 0xB4: case 0xB6: out += 'o'; break;
        case 0x92: case 0x93: case 0x94: case 0x96: out += 'O'; break;
        case 0xB9: case 0xBA: case 0xBB: case 0xBC: out += 'u'; break;
        case 0x99: case 0x9A: case 0x9B: case 0x9C: out += 'U'; break;
        case 0xBF: out += 'y'; break;
        default: out += '?'; break;
      }
    } else if (c == 0xC5 && i + 1 < len) {
      uint8_t n = static_cast<uint8_t>(utf8[++i]);
      if (n == 0x93) out += "oe";
      else if (n == 0x92) out += "OE";
    } else if (c == 0xE2 && i + 2 < len) {
      uint8_t b1 = static_cast<uint8_t>(utf8[i + 1]);
      uint8_t b2 = static_cast<uint8_t>(utf8[i + 2]);
      i += 2;
      if (b1 == 0x80 && (b2 == 0x98 || b2 == 0x99)) out += '\'';
      else if (b1 == 0x80 && (b2 == 0x9C || b2 == 0x9D)) out += '"';
      else if (b1 == 0x80 && (b2 == 0x93 || b2 == 0x94)) out += '-';
      else if (b1 == 0x80 && b2 == 0xA6) out += "...";
    } else if (c == 0xC2 && i + 1 < len) {
      uint8_t n = static_cast<uint8_t>(utf8[++i]);
      if (n == 0xA0) out += ' ';
      else if (n == 0xAB || n == 0xBB) out += '"';
      else if (n == 0xB0) out += ' ';
    }
  }
  return out;
}

String QuizView::topicDisplayLabel(const String& topic, bool english) {
  if (topic == "geography") return english ? "Geography" : "Geographie";
  if (topic == "science") return english ? "Science" : "Sciences";
  if (topic == "general") return english ? "General Knowledge" : "Culture generale";
  return toDisplayAscii(topic);
}

void QuizView::begin() {
  M5.Display.setRotation(0);
  renderedOnce_ = false;
  wasTouching_ = false;
  lastTouchMs_ = 0;
}

bool QuizView::hasChanged(const QuizViewState& s) const {
  if (!renderedOnce_) return true;
  return s.screen != lastState_.screen ||
         s.english != lastState_.english ||
         s.voiceEnabled != lastState_.voiceEnabled ||
         s.ttsAvailable != lastState_.ttsAvailable ||
         s.isSpeaking != lastState_.isSpeaking ||
         s.feedbackImmediate != lastState_.feedbackImmediate ||
         s.isPreview != lastState_.isPreview ||
         s.currentPosition != lastState_.currentPosition ||
         s.totalQuestions != lastState_.totalQuestions ||
         s.score != lastState_.score ||
         s.reviewIndex != lastState_.reviewIndex ||
         s.lastSelected != lastState_.lastSelected ||
         s.lastCorrect != lastState_.lastCorrect ||
         s.quizName != lastState_.quizName ||
         s.topic != lastState_.topic ||
         s.questionText != lastState_.questionText;
}

void QuizView::drawWrappedText(const String& text,
                               int16_t x,
                               int16_t y,
                               int16_t maxWidthPx,
                               uint8_t maxLines,
                               uint8_t textSize,
                               uint16_t fgColor,
                               uint16_t bgColor) {
  const int16_t charW = 6 * textSize;
  const int16_t lineH = 8 * textSize + 4;
  const size_t maxChars = (maxWidthPx > charW) ? static_cast<size_t>(maxWidthPx / charW) : 1;

  String ascii = toDisplayAscii(text);
  ascii.trim();

  std::vector<String> lines;
  String currentLine;
  size_t pos = 0;
  while (pos < ascii.length() && lines.size() < maxLines) {
    while (pos < ascii.length() && ascii[pos] == ' ') pos++;
    if (pos >= ascii.length()) break;
    size_t end = pos;
    while (end < ascii.length() && ascii[end] != ' ') end++;
    String word = ascii.substring(pos, end);
    pos = end;

    if (currentLine.isEmpty()) {
      if (word.length() <= maxChars) {
        currentLine = word;
      } else {
        currentLine = word.substring(0, maxChars);
      }
    } else if (currentLine.length() + 1 + word.length() <= maxChars) {
      currentLine += " " + word;
    } else {
      lines.push_back(currentLine);
      if (lines.size() >= maxLines) break;
      currentLine = (word.length() <= maxChars) ? word : word.substring(0, maxChars);
    }
  }
  if (!currentLine.isEmpty() && lines.size() < maxLines) {
    lines.push_back(currentLine);
  }

  M5.Display.setTextDatum(top_left);
  M5.Display.setTextSize(textSize);
  M5.Display.setTextColor(fgColor, bgColor);
  for (size_t i = 0; i < lines.size(); ++i) {
    M5.Display.setCursor(x, y + static_cast<int16_t>(i) * lineH);
    M5.Display.print(lines[i]);
  }
}

void QuizView::render(const QuizViewState& state) {
  if (!hasChanged(state)) return;
  lastState_ = state;
  renderedOnce_ = true;

  M5.Display.startWrite();
  M5.Display.clearClipRect();
  M5.Display.setFont(&fonts::Font0);
  M5.Display.setTextPadding(0);
  switch (state.screen) {
    case QuizScreen::HOME:
      renderHome(state);
      break;
    case QuizScreen::QUESTION:
      renderQuestion(state);
      break;
    case QuizScreen::RESULT:
      renderResult(state);
      break;
    case QuizScreen::SUMMARY:
      renderSummary(state);
      break;
    case QuizScreen::REVIEW:
      renderReview(state);
      break;
  }
  M5.Display.endWrite();
}

void QuizView::renderHome(const QuizViewState& s) {
  M5.Display.fillScreen(kColorBg);

  // Header
  M5.Display.fillRoundRect(12, 8, 216, 34, 8, kColorTurquoise);
  M5.Display.setTextDatum(middle_left);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorCard, kColorTurquoise);
  String title = toDisplayAscii(s.quizName);
  if (title.length() > 16) title = title.substring(0, 16);
  M5.Display.drawString(title, 22, 25);

  // Bouton RETOUR (Assistant)
  M5.Display.fillRoundRect(kHomeBackBtn.x, kHomeBackBtn.y, kHomeBackBtn.w, kHomeBackBtn.h, 8, kColorCard);
  M5.Display.drawRoundRect(kHomeBackBtn.x, kHomeBackBtn.y, kHomeBackBtn.w, kHomeBackBtn.h, 8, kColorBorder);
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.drawString(s.english ? "ASSISTANT" : "ASSISTANT",
                        kHomeBackBtn.x + kHomeBackBtn.w / 2,
                        kHomeBackBtn.y + kHomeBackBtn.h / 2);

  // Carte centrale
  M5.Display.fillRoundRect(12, 50, 296, 108, 10, kColorCard);
  M5.Display.drawRoundRect(12, 50, 296, 108, 10, kColorBorder);

  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.drawString(topicDisplayLabel(s.topic, s.english), 160, 76);

  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorMuted, kColorCard);
  String countStr = String(s.totalQuestions) + (s.english ? " questions" : " questions");
  if (s.isPreview) {
    countStr += s.english ? "  |  Preview" : "  |  Essai";
  }
  M5.Display.drawString(countStr, 160, 106);

  String voiceStr;
  if (!s.voiceEnabled) {
    voiceStr = s.english ? "Touch mode (voice off)" : "Mode tactile (voix coupee)";
  } else if (s.ttsAvailable) {
    voiceStr = s.english ? "Voice playback ready" : "Lecture vocale prete";
  } else {
    voiceStr = s.english ? "Touch mode (offline)" : "Mode tactile (hors ligne)";
  }
  M5.Display.drawString(voiceStr, 160, 130);

  // Bouton COMMENCER
  M5.Display.fillRoundRect(kHomeStartBtn.x, kHomeStartBtn.y, kHomeStartBtn.w, kHomeStartBtn.h, 12, kColorGreen);
  M5.Display.setTextColor(kColorCard, kColorGreen);
  M5.Display.setTextSize(3);
  M5.Display.drawString(s.english ? "START" : "COMMENCER",
                        kHomeStartBtn.x + kHomeStartBtn.w / 2,
                        kHomeStartBtn.y + kHomeStartBtn.h / 2);
  M5.Display.setTextDatum(top_left);
}

void QuizView::renderQuestion(const QuizViewState& s) {
  M5.Display.fillScreen(kColorBg);

  // Barre supérieure compacte
  M5.Display.fillRoundRect(12, 6, 218, 28, 7, kColorCard);
  M5.Display.drawRoundRect(12, 6, 218, 28, 7, kColorBorder);
  M5.Display.setTextDatum(middle_left);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorPrimary, kColorCard);
  String prog = String("Q ") + String(s.currentPosition + 1) + "/" + String(s.totalQuestions);
  M5.Display.drawString(prog, 22, 20);

  M5.Display.setTextDatum(middle_right);
  M5.Display.setTextColor(kColorText, kColorCard);
  String scoreTxt = (s.english ? "Score: " : "Score : ") + String(s.score);
  M5.Display.drawString(scoreTxt, 220, 20);

  // Bouton haut-droite : STOP si lecture audio, sinon AUDIO si TTS dispo, sinon QUITTER
  uint16_t topBtnCol = kColorCard;
  uint16_t topTxtCol = kColorText;
  const char* topLabel = s.english ? "EXIT" : "QUITTER";
  if (s.isSpeaking) {
    topBtnCol = kColorRed;
    topTxtCol = kColorCard;
    topLabel = "STOP";
  } else if (s.voiceEnabled && s.ttsAvailable) {
    topBtnCol = kColorPrimary;
    topTxtCol = kColorCard;
    topLabel = s.english ? "LISTEN" : "ECOUTER";
  }
  M5.Display.fillRoundRect(kQTopRightBtn.x, kQTopRightBtn.y, kQTopRightBtn.w, kQTopRightBtn.h, 7, topBtnCol);
  if (topBtnCol == kColorCard) {
    M5.Display.drawRoundRect(kQTopRightBtn.x, kQTopRightBtn.y, kQTopRightBtn.w, kQTopRightBtn.h, 7, kColorBorder);
  }
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(topTxtCol, topBtnCol);
  M5.Display.drawString(topLabel,
                        kQTopRightBtn.x + kQTopRightBtn.w / 2,
                        kQTopRightBtn.y + kQTopRightBtn.h / 2);

  // Carte Question (y=40..108, h=68)
  M5.Display.fillRoundRect(12, 40, 296, 68, 9, kColorCard);
  M5.Display.drawRoundRect(12, 40, 296, 68, 9, kColorBorder);
  drawWrappedText(s.questionText, 20, 48, 280, 4, 1, kColorText, kColorCard);

  // 3 grands boutons tactiles A, B, C
  const char* letters[3] = {"A", "B", "C"};
  for (int i = 0; i < 3; ++i) {
    const Rect& r = kQAnsBtns[i];
    M5.Display.fillRoundRect(r.x, r.y, r.w, r.h, 8, kColorCard);
    M5.Display.drawRoundRect(r.x, r.y, r.w, r.h, 8, kColorPrimary);

    // Badge lettre
    M5.Display.fillRoundRect(r.x + 5, r.y + 5, 26, r.h - 10, 6, kColorPrimary);
    M5.Display.setTextDatum(middle_center);
    M5.Display.setTextSize(2);
    M5.Display.setTextColor(kColorCard, kColorPrimary);
    M5.Display.drawString(letters[i], r.x + 18, r.y + r.h / 2);

    // Texte réponse
    M5.Display.setTextDatum(middle_left);
    M5.Display.setTextSize(1);
    M5.Display.setTextColor(kColorText, kColorCard);
    String ans = toDisplayAscii(s.answers[i]);
    if (ans.length() > 40) ans = ans.substring(0, 38) + "..";
    M5.Display.drawString(ans, r.x + 40, r.y + r.h / 2);
  }
  M5.Display.setTextDatum(top_left);
}

void QuizView::renderResult(const QuizViewState& s) {
  M5.Display.fillScreen(kColorBg);

  uint16_t bannerCol = s.lastCorrect ? kColorGreen : kColorRed;
  M5.Display.fillRoundRect(12, 10, 296, 44, 10, bannerCol);
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorCard, bannerCol);
  const char* verdict = s.lastCorrect
                            ? (s.english ? "Correct!" : "Bonne reponse !")
                            : (s.english ? "Incorrect" : "Mauvaise reponse");
  M5.Display.drawString(verdict, 160, 32);

  // Carte détail
  M5.Display.fillRoundRect(12, 62, 296, 104, 10, kColorCard);
  M5.Display.drawRoundRect(12, 62, 296, 104, 10, kColorBorder);

  const char* letters[3] = {"A", "B", "C"};
  if (s.feedbackImmediate && s.correctIndex < 3) {
    M5.Display.setTextDatum(top_left);
    M5.Display.setTextSize(1);
    M5.Display.setTextColor(kColorMuted, kColorCard);
    M5.Display.setCursor(22, 74);
    M5.Display.print(s.english ? "Correct answer:" : "Bonne reponse :");

    String corr = String(letters[s.correctIndex]) + " - " + s.answers[s.correctIndex];
    drawWrappedText(corr, 22, 92, 276, 2, 1, kColorGreen, kColorCard);
  }

  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorText, kColorCard);
  String scoreStr = (s.english ? "Score: " : "Score : ") + String(s.score) + " / " + String(s.totalQuestions);
  M5.Display.drawString(scoreStr, 160, 144);

  // Bouton STOP si audio actif + SUIVANT
  if (s.isSpeaking) {
    M5.Display.fillRoundRect(kResStopBtn.x, kResStopBtn.y, kResStopBtn.w, kResStopBtn.h, 10, kColorRed);
    M5.Display.setTextColor(kColorCard, kColorRed);
    M5.Display.setTextSize(2);
    M5.Display.drawString("STOP", kResStopBtn.x + kResStopBtn.w / 2, kResStopBtn.y + kResStopBtn.h / 2);

    M5.Display.fillRoundRect(kResNextWithStopBtn.x, kResNextWithStopBtn.y,
                             kResNextWithStopBtn.w, kResNextWithStopBtn.h, 10, kColorPrimary);
    M5.Display.setTextColor(kColorCard, kColorPrimary);
    M5.Display.drawString(s.english ? "NEXT" : "SUIVANT",
                          kResNextWithStopBtn.x + kResNextWithStopBtn.w / 2,
                          kResNextWithStopBtn.y + kResNextWithStopBtn.h / 2);
  } else {
    M5.Display.fillRoundRect(kResNextFullBtn.x, kResNextFullBtn.y,
                             kResNextFullBtn.w, kResNextFullBtn.h, 10, kColorPrimary);
    M5.Display.setTextColor(kColorCard, kColorPrimary);
    M5.Display.setTextSize(3);
    M5.Display.drawString(s.english ? "NEXT" : "SUIVANT",
                          kResNextFullBtn.x + kResNextFullBtn.w / 2,
                          kResNextFullBtn.y + kResNextFullBtn.h / 2);
  }
  M5.Display.setTextDatum(top_left);
}

void QuizView::renderSummary(const QuizViewState& s) {
  M5.Display.fillScreen(kColorBg);

  M5.Display.fillRoundRect(12, 8, 296, 34, 8, kColorTurquoise);
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorCard, kColorTurquoise);
  M5.Display.drawString(s.english ? "Quiz Complete" : "Quiz termine", 160, 25);

  M5.Display.fillRoundRect(12, 48, 296, 80, 10, kColorCard);
  M5.Display.drawRoundRect(12, 48, 296, 80, 10, kColorBorder);

  M5.Display.setTextSize(3);
  M5.Display.setTextColor(kColorPrimary, kColorCard);
  String scoreStr = String(s.score) + " / " + String(s.totalQuestions) + "  (" + String(s.successPercent) + "%)";
  M5.Display.drawString(scoreStr, 160, 74);

  const char* msg = "";
  if (s.successPercent >= 80) {
    msg = s.english ? "Excellent job!" : "Excellent travail !";
  } else if (s.successPercent >= 50) {
    msg = s.english ? "Good effort, keep going!" : "Bien joue, continuez !";
  } else {
    msg = s.english ? "Nice try, play again!" : "Bel essai, rejouez !";
  }
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorMuted, kColorCard);
  M5.Display.drawString(msg, 160, 108);

  // Bouton CORRECTIONS ou STOP audio
  if (s.isSpeaking) {
    M5.Display.fillRoundRect(kSumReviewBtn.x, kSumReviewBtn.y, kSumReviewBtn.w, kSumReviewBtn.h, 8, kColorRed);
    M5.Display.setTextSize(2);
    M5.Display.setTextColor(kColorCard, kColorRed);
    M5.Display.drawString("STOP AUDIO", kSumReviewBtn.x + kSumReviewBtn.w / 2, kSumReviewBtn.y + kSumReviewBtn.h / 2);
  } else {
    M5.Display.fillRoundRect(kSumReviewBtn.x, kSumReviewBtn.y, kSumReviewBtn.w, kSumReviewBtn.h, 8, kColorBtnBg);
    M5.Display.drawRoundRect(kSumReviewBtn.x, kSumReviewBtn.y, kSumReviewBtn.w, kSumReviewBtn.h, 8, kColorBorder);
    M5.Display.setTextSize(1);
    M5.Display.setTextColor(kColorText, kColorBtnBg);
    M5.Display.drawString(s.english ? "VIEW CORRECTIONS" : "VOIR LES CORRECTIONS",
                          kSumReviewBtn.x + kSumReviewBtn.w / 2,
                          kSumReviewBtn.y + kSumReviewBtn.h / 2);
  }

  // Boutons REJOUER + RETOUR
  M5.Display.fillRoundRect(kSumReplayBtn.x, kSumReplayBtn.y, kSumReplayBtn.w, kSumReplayBtn.h, 10, kColorGreen);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorCard, kColorGreen);
  M5.Display.drawString(s.english ? "REPLAY" : "REJOUER",
                        kSumReplayBtn.x + kSumReplayBtn.w / 2,
                        kSumReplayBtn.y + kSumReplayBtn.h / 2);

  M5.Display.fillRoundRect(kSumBackBtn.x, kSumBackBtn.y, kSumBackBtn.w, kSumBackBtn.h, 10, kColorCard);
  M5.Display.drawRoundRect(kSumBackBtn.x, kSumBackBtn.y, kSumBackBtn.w, kSumBackBtn.h, 10, kColorBorder);
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.drawString(s.english ? "BACK" : "RETOUR",
                        kSumBackBtn.x + kSumBackBtn.w / 2,
                        kSumBackBtn.y + kSumBackBtn.h / 2);
  M5.Display.setTextDatum(top_left);
}

void QuizView::renderReview(const QuizViewState& s) {
  M5.Display.fillScreen(kColorBg);

  M5.Display.fillRoundRect(12, 8, 296, 30, 8, kColorPrimary);
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorCard, kColorPrimary);
  String hdr = (s.english ? "Correction " : "Correction ") +
               String(s.reviewIndex + 1) + "/" + String(s.totalQuestions);
  M5.Display.drawString(hdr, 160, 23);

  M5.Display.fillRoundRect(12, 44, 296, 130, 10, kColorCard);
  M5.Display.drawRoundRect(12, 44, 296, 130, 10, kColorBorder);

  drawWrappedText(s.questionText, 20, 52, 280, 3, 1, kColorText, kColorCard);

  const char* letters[3] = {"A", "B", "C"};
  if (s.correctIndex < 3) {
    String okTxt = String(s.english ? "Correct: " : "Bonne : ") +
                   letters[s.correctIndex] + " - " + s.answers[s.correctIndex];
    drawWrappedText(okTxt, 20, 102, 280, 2, 1, kColorGreen, kColorCard);
  }
  if (s.lastSelected >= 0 && s.lastSelected < 3) {
    uint16_t col = (static_cast<uint8_t>(s.lastSelected) == s.correctIndex) ? kColorGreen : kColorRed;
    String mine = String(s.english ? "Yours: " : "Votre choix : ") +
                  letters[s.lastSelected] + " - " + s.answers[s.lastSelected];
    drawWrappedText(mine, 20, 136, 280, 2, 1, col, kColorCard);
  }

  M5.Display.fillRoundRect(kRevCloseBtn.x, kRevCloseBtn.y, kRevCloseBtn.w, kRevCloseBtn.h, 9, kColorCard);
  M5.Display.drawRoundRect(kRevCloseBtn.x, kRevCloseBtn.y, kRevCloseBtn.w, kRevCloseBtn.h, 9, kColorBorder);
  M5.Display.setTextDatum(middle_center);
  M5.Display.setTextSize(2);
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.drawString(s.english ? "DONE" : "FIN",
                        kRevCloseBtn.x + kRevCloseBtn.w / 2,
                        kRevCloseBtn.y + kRevCloseBtn.h / 2);

  M5.Display.fillRoundRect(kRevNextBtn.x, kRevNextBtn.y, kRevNextBtn.w, kRevNextBtn.h, 9, kColorPrimary);
  M5.Display.setTextColor(kColorCard, kColorPrimary);
  M5.Display.drawString(s.english ? "NEXT" : "SUIVANT",
                        kRevNextBtn.x + kRevNextBtn.w / 2,
                        kRevNextBtn.y + kRevNextBtn.h / 2);
  M5.Display.setTextDatum(top_left);
}

QuizUiAction QuizView::pollTouch(const QuizViewState& s) {
  if (M5.Touch.getCount() == 0) {
    wasTouching_ = false;
    return QuizUiAction::NONE;
  }
  auto detail = M5.Touch.getDetail(0);
  if (!detail.isPressed()) {
    wasTouching_ = false;
    return QuizUiAction::NONE;
  }
  if (wasTouching_) return QuizUiAction::NONE;
  wasTouching_ = true;

  uint32_t now = millis();
  if (now - lastTouchMs_ < 220) return QuizUiAction::NONE;
  lastTouchMs_ = now;

  const int16_t tx = detail.x;
  const int16_t ty = detail.y;

  switch (s.screen) {
    case QuizScreen::HOME:
      if (hit(tx, ty, kHomeStartBtn)) return QuizUiAction::START;
      if (hit(tx, ty, kHomeBackBtn)) return QuizUiAction::RETURN_ASSISTANT;
      break;

    case QuizScreen::QUESTION:
      if (hit(tx, ty, kQTopRightBtn)) {
        if (s.isSpeaking) return QuizUiAction::STOP_AUDIO;
        if (s.voiceEnabled && s.ttsAvailable) return QuizUiAction::REPLAY_AUDIO;
        return QuizUiAction::RETURN_ASSISTANT;
      }
      if (hit(tx, ty, kQAnsBtns[0])) return QuizUiAction::ANSWER_A;
      if (hit(tx, ty, kQAnsBtns[1])) return QuizUiAction::ANSWER_B;
      if (hit(tx, ty, kQAnsBtns[2])) return QuizUiAction::ANSWER_C;
      break;

    case QuizScreen::RESULT:
      if (s.isSpeaking) {
        if (hit(tx, ty, kResStopBtn)) return QuizUiAction::STOP_AUDIO;
        if (hit(tx, ty, kResNextWithStopBtn)) return QuizUiAction::NEXT;
      } else {
        if (hit(tx, ty, kResNextFullBtn)) return QuizUiAction::NEXT;
      }
      break;

    case QuizScreen::SUMMARY:
      if (hit(tx, ty, kSumReviewBtn)) {
        return s.isSpeaking ? QuizUiAction::STOP_AUDIO : QuizUiAction::OPEN_REVIEW;
      }
      if (hit(tx, ty, kSumReplayBtn)) return QuizUiAction::REPLAY_GAME;
      if (hit(tx, ty, kSumBackBtn)) return QuizUiAction::RETURN_ASSISTANT;
      break;

    case QuizScreen::REVIEW:
      if (hit(tx, ty, kRevCloseBtn)) return QuizUiAction::CLOSE_REVIEW;
      if (hit(tx, ty, kRevNextBtn)) return QuizUiAction::NEXT_REVIEW;
      break;
  }

  return QuizUiAction::NONE;
}

}  // namespace vkstudio
