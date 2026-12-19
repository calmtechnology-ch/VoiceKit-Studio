#pragma once

#include <cstddef>
#include <cstdint>
#include <string>

namespace vkstudio {
namespace voice_cmd {

enum class RejectionReason : uint8_t {
  NONE = 0,
  EMPTY_TRANSCRIPT,
  UNKNOWN_COMMAND,
  COMPOUND_COMMAND
};

struct MatchResult {
  bool recognized = false;
  std::string command;
  std::string param;
  RejectionReason rejectionReason = RejectionReason::NONE;
};

struct PhraseEntry {
  const char* phrase;
  const char* command;
  const char* param;
};

// Closed grammar of full normalized sentences (FR / EN) — exact match only.
// Synchronized with public/js/apps/voiceCommandGrammar.js.
inline constexpr PhraseEntry kPhraseTable[] = {
    // 1. set_screen_color — red
    {"affiche un ecran rouge", "set_screen_color", "red"},
    {"affiche l ecran rouge", "set_screen_color", "red"},
    {"mets un ecran rouge", "set_screen_color", "red"},
    {"mets l ecran rouge", "set_screen_color", "red"},
    {"mets l ecran en rouge", "set_screen_color", "red"},
    {"passe l ecran en rouge", "set_screen_color", "red"},
    {"show a red screen", "set_screen_color", "red"},
    {"show the red screen", "set_screen_color", "red"},
    {"display a red screen", "set_screen_color", "red"},
    {"set the screen to red", "set_screen_color", "red"},
    {"set screen to red", "set_screen_color", "red"},
    {"make the screen red", "set_screen_color", "red"},
    {"turn the screen red", "set_screen_color", "red"},

    // 2. set_screen_color — blue
    {"affiche un ecran bleu", "set_screen_color", "blue"},
    {"affiche l ecran bleu", "set_screen_color", "blue"},
    {"mets un ecran bleu", "set_screen_color", "blue"},
    {"mets l ecran bleu", "set_screen_color", "blue"},
    {"mets l ecran en bleu", "set_screen_color", "blue"},
    {"passe l ecran en bleu", "set_screen_color", "blue"},
    {"show a blue screen", "set_screen_color", "blue"},
    {"show the blue screen", "set_screen_color", "blue"},
    {"display a blue screen", "set_screen_color", "blue"},
    {"set the screen to blue", "set_screen_color", "blue"},
    {"set screen to blue", "set_screen_color", "blue"},
    {"make the screen blue", "set_screen_color", "blue"},
    {"turn the screen blue", "set_screen_color", "blue"},

    // 3. set_screen_color — green
    {"affiche un ecran vert", "set_screen_color", "green"},
    {"affiche l ecran vert", "set_screen_color", "green"},
    {"mets un ecran vert", "set_screen_color", "green"},
    {"mets l ecran vert", "set_screen_color", "green"},
    {"mets l ecran en vert", "set_screen_color", "green"},
    {"passe l ecran en vert", "set_screen_color", "green"},
    {"show a green screen", "set_screen_color", "green"},
    {"show the green screen", "set_screen_color", "green"},
    {"display a green screen", "set_screen_color", "green"},
    {"set the screen to green", "set_screen_color", "green"},
    {"set screen to green", "set_screen_color", "green"},
    {"make the screen green", "set_screen_color", "green"},
    {"turn the screen green", "set_screen_color", "green"},

    // 4. draw_shape — circle
    {"affiche un cercle", "draw_shape", "circle"},
    {"dessine un cercle", "draw_shape", "circle"},
    {"affiche un rond", "draw_shape", "circle"},
    {"dessine un rond", "draw_shape", "circle"},
    {"show a circle", "draw_shape", "circle"},
    {"draw a circle", "draw_shape", "circle"},
    {"display a circle", "draw_shape", "circle"},

    // 5. draw_shape — square
    {"affiche un carre", "draw_shape", "square"},
    {"dessine un carre", "draw_shape", "square"},
    {"show a square", "draw_shape", "square"},
    {"draw a square", "draw_shape", "square"},
    {"display a square", "draw_shape", "square"},

    // 6. clear_screen
    {"efface l ecran", "clear_screen", ""},
    {"nettoie l ecran", "clear_screen", ""},
    {"vide l ecran", "clear_screen", ""},
    {"clear the screen", "clear_screen", ""},
    {"clear screen", "clear_screen", ""},
    {"clean the screen", "clear_screen", ""},

    // 7. adjust_volume — up
    {"augmente le volume", "adjust_volume", "up"},
    {"monte le volume", "adjust_volume", "up"},
    {"augmente le son", "adjust_volume", "up"},
    {"monte le son", "adjust_volume", "up"},
    {"increase the volume", "adjust_volume", "up"},
    {"increase volume", "adjust_volume", "up"},
    {"raise the volume", "adjust_volume", "up"},
    {"turn up the volume", "adjust_volume", "up"},
    {"turn the volume up", "adjust_volume", "up"},

    // 8. adjust_volume — down
    {"diminue le volume", "adjust_volume", "down"},
    {"baisse le volume", "adjust_volume", "down"},
    {"diminue le son", "adjust_volume", "down"},
    {"baisse le son", "adjust_volume", "down"},
    {"decrease the volume", "adjust_volume", "down"},
    {"decrease volume", "adjust_volume", "down"},
    {"lower the volume", "adjust_volume", "down"},
    {"turn down the volume", "adjust_volume", "down"},
    {"turn the volume down", "adjust_volume", "down"},
};

inline constexpr const char* kPolitenessAffixes[] = {
    "s il te plait",
    "s il vous plait",
    "stp",
    "svp",
    "please",
};

inline bool isAsciiSeparator(unsigned char c) {
  switch (c) {
    case ' ':
    case '\t':
    case '\r':
    case '\n':
    case '\'':
    case '`':
    case '"':
    case '.':
    case ',':
    case '!':
    case '?':
    case ';':
    case ':':
    case '(':
    case ')':
    case '[':
    case ']':
    case '-':
    case '/':
    case '_':
      return true;
    default:
      return false;
  }
}

inline void appendSpace(std::string& out, bool& lastWasSpace) {
  if (!lastWasSpace) {
    out.push_back(' ');
    lastWasSpace = true;
  }
}

// Normalize a copy of UTF-8 text without merging distinct words or silently
// dropping unknown non-punctuation characters.
inline std::string normalizeTranscriptForCommand(const std::string& input) {
  std::string out;
  out.reserve(input.size());
  bool lastWasSpace = true;

  const size_t n = input.size();
  size_t i = 0;
  while (i < n) {
    const unsigned char b0 = static_cast<unsigned char>(input[i]);

    // ASCII byte
    if (b0 < 0x80) {
      if (isAsciiSeparator(b0)) {
        appendSpace(out, lastWasSpace);
      } else if (b0 >= 'A' && b0 <= 'Z') {
        out.push_back(static_cast<char>(b0 + ('a' - 'A')));
        lastWasSpace = false;
      } else {
        out.push_back(static_cast<char>(b0));
        lastWasSpace = false;
      }
      ++i;
      continue;
    }

    // 2-byte UTF-8 sequences
    if (i + 1 < n) {
      const unsigned char b1 = static_cast<unsigned char>(input[i + 1]);
      if (b0 == 0xC2 && (b1 == 0xA0 || b1 == 0xAB || b1 == 0xBB)) {
        // NBSP, «, »
        appendSpace(out, lastWasSpace);
        i += 2;
        continue;
      }
      if (b0 == 0xC3) {
        char mapped = 0;
        if ((b1 >= 0x80 && b1 <= 0x85) || (b1 >= 0xA0 && b1 <= 0xA5)) {
          mapped = 'a';
        } else if (b1 == 0x87 || b1 == 0xA7) {
          mapped = 'c';
        } else if ((b1 >= 0x88 && b1 <= 0x8B) || (b1 >= 0xA8 && b1 <= 0xAB)) {
          mapped = 'e';
        } else if ((b1 >= 0x8C && b1 <= 0x8F) || (b1 >= 0xAC && b1 <= 0xAF)) {
          mapped = 'i';
        } else if (b1 == 0x91 || b1 == 0xB1) {
          mapped = 'n';
        } else if ((b1 >= 0x92 && b1 <= 0x96) || (b1 >= 0xB2 && b1 <= 0xB6)) {
          mapped = 'o';
        } else if ((b1 >= 0x99 && b1 <= 0x9C) || (b1 >= 0xB9 && b1 <= 0xBC)) {
          mapped = 'u';
        } else if (b1 == 0x9D || b1 == 0xBD || b1 == 0xBF) {
          mapped = 'y';
        }
        if (mapped != 0) {
          out.push_back(mapped);
          lastWasSpace = false;
          i += 2;
          continue;
        }
      }
      if (b0 == 0xC5 && (b1 == 0x92 || b1 == 0x93)) {
        // Œ / œ
        out.append("oe");
        lastWasSpace = false;
        i += 2;
        continue;
      }
    }

    // 3-byte UTF-8 typographic punctuation / spaces (U+2000..U+202F)
    if (i + 2 < n && b0 == 0xE2 && static_cast<unsigned char>(input[i + 1]) == 0x80) {
      const unsigned char b2 = static_cast<unsigned char>(input[i + 2]);
      const bool isTypoSep =
          (b2 >= 0x80 && b2 <= 0x8B) ||  // Unicode spaces
          (b2 >= 0x90 && b2 <= 0x95) ||  // Dashes
          (b2 >= 0x98 && b2 <= 0x9F) ||  // Curly quotes & apostrophes
          (b2 == 0xA6) ||                // Ellipsis …
          (b2 == 0xAF);                  // Narrow NBSP
      if (isTypoSep) {
        appendSpace(out, lastWasSpace);
        i += 3;
        continue;
      }
    }

    // Preserve any unrecognized byte verbatim so invalid text cannot silently
    // collapse into an authorized command.
    out.push_back(static_cast<char>(b0));
    lastWasSpace = false;
    ++i;
  }

  while (!out.empty() && out.back() == ' ') {
    out.pop_back();
  }
  return out;
}

inline std::string stripPolitenessAffixes(const std::string& normalized) {
  std::string s = normalized;

  for (const char* affix : kPolitenessAffixes) {
    const std::string prefix = std::string(affix) + " ";
    if (s.size() > prefix.size() && s.compare(0, prefix.size(), prefix) == 0) {
      s.erase(0, prefix.size());
      break;
    }
  }

  for (const char* affix : kPolitenessAffixes) {
    const std::string suffix = std::string(" ") + affix;
    if (s.size() > suffix.size() &&
        s.compare(s.size() - suffix.size(), suffix.size(), suffix) == 0) {
      s.erase(s.size() - suffix.size());
      break;
    }
  }

  return s;
}

inline bool isNegationToken(const std::string& tok) {
  return tok == "ne" || tok == "n" || tok == "pas" || tok == "jamais" ||
         tok == "not" || tok == "don" || tok == "dont" || tok == "doesn" ||
         tok == "doesnt" || tok == "never" || tok == "no";
}

inline uint8_t conceptBitForToken(const std::string& tok) {
  if (tok == "rouge" || tok == "red") return 1u << 0;
  if (tok == "bleu" || tok == "blue") return 1u << 1;
  if (tok == "vert" || tok == "green") return 1u << 2;
  if (tok == "cercle" || tok == "rond" || tok == "circle") return 1u << 3;
  if (tok == "carre" || tok == "square") return 1u << 4;
  if (tok == "efface" || tok == "nettoie" || tok == "vide" || tok == "clear" || tok == "clean") {
    return 1u << 5;
  }
  if (tok == "augmente" || tok == "monte" || tok == "increase" || tok == "raise" || tok == "up") {
    return 1u << 6;
  }
  if (tok == "diminue" || tok == "baisse" || tok == "decrease" || tok == "lower" || tok == "down") {
    return 1u << 7;
  }
  return 0;
}

inline bool isCompoundRejection(const std::string& normalized) {
  uint8_t conceptMask = 0;
  size_t pos = 0;
  const size_t n = normalized.size();
  while (pos < n) {
    while (pos < n && normalized[pos] == ' ') ++pos;
    if (pos >= n) break;
    size_t end = pos;
    while (end < n && normalized[end] != ' ') ++end;
    const std::string tok = normalized.substr(pos, end - pos);
    if (isNegationToken(tok)) {
      return false;
    }
    conceptMask |= conceptBitForToken(tok);
    pos = end;
  }

  int count = 0;
  for (uint8_t m = conceptMask; m != 0; m = static_cast<uint8_t>(m & (m - 1))) {
    ++count;
  }
  return count >= 2;
}

inline bool isAllowedLocalCommand(const std::string& command, const std::string& param) {
  if (command == "set_screen_color") {
    return param == "red" || param == "blue" || param == "green";
  }
  if (command == "draw_shape") {
    return param == "circle" || param == "square";
  }
  if (command == "clear_screen") {
    return param.empty();
  }
  if (command == "adjust_volume") {
    return param == "up" || param == "down";
  }
  return false;
}

inline const char* rejectionMessage(RejectionReason reason, bool english) {
  if (reason == RejectionReason::COMPOUND_COMMAND) {
    return english ? "One command at a time." : "Une seule commande à la fois.";
  }
  return english ? "Unknown voice command." : "Commande vocale non reconnue.";
}

inline MatchResult matchVoiceCommand(const std::string& transcript) {
  MatchResult out;
  const std::string normalized = normalizeTranscriptForCommand(transcript);
  if (normalized.empty()) {
    out.rejectionReason = RejectionReason::EMPTY_TRANSCRIPT;
    return out;
  }

  const std::string candidate = stripPolitenessAffixes(normalized);
  for (const auto& entry : kPhraseTable) {
    if (candidate == entry.phrase) {
      if (isAllowedLocalCommand(entry.command, entry.param)) {
        out.recognized = true;
        out.command = entry.command;
        out.param = entry.param;
        out.rejectionReason = RejectionReason::NONE;
      }
      return out;
    }
  }

  out.rejectionReason = isCompoundRejection(candidate)
                            ? RejectionReason::COMPOUND_COMMAND
                            : RejectionReason::UNKNOWN_COMMAND;
  return out;
}

}  // namespace voice_cmd
}  // namespace vkstudio
