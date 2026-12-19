#pragma once

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace vkstudio {
namespace stt_layout {

// Disjoint 320x240 landscape layout regions for CoreS3 STT / Voice Commands UI.
// All bounds are inclusive in design spec:
//   Header   : x 0..319,  y 0..39   (320 x 40)
//   Card     : x 10..309, y 44..199 (300 x 156)
//   Text box : x 20..299, y 54..189 (280 x 136)
//   Mic bar  : x 20..299, y 212..221 (280 x 10)
struct Rect {
  int x;
  int y;
  int w;
  int h;

  constexpr int right() const { return x + w - 1; }
  constexpr int bottom() const { return y + h - 1; }
};

constexpr int kScreenWidth = 320;
constexpr int kScreenHeight = 240;

constexpr Rect kHeaderRect = {0, 0, 320, 40};
constexpr Rect kCardRect = {10, 44, 300, 156};
constexpr Rect kTextRect = {20, 54, 280, 136};
constexpr Rect kMicBarRect = {20, 212, 280, 10};

constexpr int kHeaderLeftMargin = 12;
constexpr int kHeaderRightMargin = 10;
constexpr int kHeaderMinGap = 8;
constexpr int kBadgePadX = 10;
constexpr int kBadgeHeight = 24;
constexpr int kBadgeY = 8;
constexpr int kBodyLineGap = 3;

using TextWidthFn = std::function<int(const std::string&)>;
using GlyphSupportFn = std::function<bool(uint32_t)>;

struct HeaderLayout {
  std::string title;
  std::string badge;
  int titleX = 0;
  int titleMaxWidth = 0;
  int titleWidth = 0;
  int badgeX = 0;
  int badgeY = 0;
  int badgeW = 0;
  int badgeH = 0;
  int badgeCenterX = 0;
  int badgeCenterY = 0;
  bool titleTruncated = false;
};

struct WrappedTextLayout {
  std::vector<std::string> lines;
  bool truncated = false;
  int lineHeight = 0;
  int maxLines = 0;
};

// Decodes the next UTF-8 codepoint starting at `pos`.
// Always advances `pos` by at least 1 byte (guarantees progress on invalid UTF-8).
// Returns false if the byte sequence at `pos` was invalid UTF-8 (outCp set to 0xFFFD).
inline bool nextUtf8Codepoint(const std::string& s, size_t& pos, uint32_t& outCp) {
  const size_t len = s.size();
  if (pos >= len) {
    outCp = 0;
    return false;
  }

  const uint8_t b0 = static_cast<uint8_t>(s[pos]);
  if (b0 < 0x80) {
    outCp = b0;
    pos += 1;
    return true;
  }

  if ((b0 & 0xE0) == 0xC0) {
    if (pos + 1 < len) {
      const uint8_t b1 = static_cast<uint8_t>(s[pos + 1]);
      if ((b1 & 0xC0) == 0x80) {
        uint32_t cp = ((b0 & 0x1FU) << 6) | (b1 & 0x3FU);
        if (cp >= 0x80) {
          outCp = cp;
          pos += 2;
          return true;
        }
      }
    }
    outCp = 0xFFFD;
    pos += 1;
    return false;
  }

  if ((b0 & 0xF0) == 0xE0) {
    if (pos + 2 < len) {
      const uint8_t b1 = static_cast<uint8_t>(s[pos + 1]);
      const uint8_t b2 = static_cast<uint8_t>(s[pos + 2]);
      if ((b1 & 0xC0) == 0x80 && (b2 & 0xC0) == 0x80) {
        uint32_t cp = ((b0 & 0x0FU) << 12) | ((b1 & 0x3FU) << 6) | (b2 & 0x3FU);
        if (cp >= 0x800 && !(cp >= 0xD800 && cp <= 0xDFFF)) {
          outCp = cp;
          pos += 3;
          return true;
        }
      }
    }
    outCp = 0xFFFD;
    pos += 1;
    return false;
  }

  if ((b0 & 0xF8) == 0xF0) {
    if (pos + 3 < len) {
      const uint8_t b1 = static_cast<uint8_t>(s[pos + 1]);
      const uint8_t b2 = static_cast<uint8_t>(s[pos + 2]);
      const uint8_t b3 = static_cast<uint8_t>(s[pos + 3]);
      if ((b1 & 0xC0) == 0x80 && (b2 & 0xC0) == 0x80 && (b3 & 0xC0) == 0x80) {
        uint32_t cp = ((b0 & 0x07U) << 18) | ((b1 & 0x3FU) << 12) |
                      ((b2 & 0x3FU) << 6) | (b3 & 0x3FU);
        if (cp >= 0x10000 && cp <= 0x10FFFF) {
          outCp = cp;
          pos += 4;
          return true;
        }
      }
    }
    outCp = 0xFFFD;
    pos += 1;
    return false;
  }

  // Continuation byte or invalid lead byte
  outCp = 0xFFFD;
  pos += 1;
  return false;
}

inline void appendUtf8(std::string& out, uint32_t cp) {
  if (cp < 0x80) {
    out.push_back(static_cast<char>(cp));
  } else if (cp < 0x800) {
    out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
  } else if (cp < 0x10000) {
    out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
    out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
  } else if (cp <= 0x10FFFF) {
    out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
    out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
    out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
    out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
  }
}

inline bool isValidUtf8(const std::string& s) {
  size_t pos = 0;
  uint32_t cp = 0;
  while (pos < s.size()) {
    if (!nextUtf8Codepoint(s, pos, cp)) return false;
  }
  return true;
}

// Default glyph coverage matching SttFont.h ranges.
inline bool defaultSttFontSupportsCodepoint(uint32_t cp) {
  if (cp >= 0x0020 && cp <= 0x007E) return true;
  if (cp >= 0x00A0 && cp <= 0x00FF) return true;
  if (cp == 0x0152 || cp == 0x0153) return true;  // Œ, œ
  if (cp == 0x0178) return true;                  // Ÿ
  if (cp == 0x2013 || cp == 0x2014) return true;  // –, —
  if (cp == 0x2018 || cp == 0x2019) return true;  // ‘, ’
  if (cp == 0x201C || cp == 0x201D) return true;  // “, ”
  if (cp == 0x2026) return true;                  // …
  if (cp == 0x20AC) return true;                  // €
  return false;
}

// Prepares UTF-8 text for display WITHOUT stripping French accents or altering the source string.
// Applies local fallbacks ONLY for glyphs absent from the active font (or control/invalid bytes).
inline std::string sanitizeForDisplay(
    const std::string& input,
    const GlyphSupportFn& hasGlyph = defaultSttFontSupportsCodepoint) {
  std::string out;
  out.reserve(input.size());

  size_t pos = 0;
  while (pos < input.size()) {
    uint32_t cp = 0;
    const bool valid = nextUtf8Codepoint(input, pos, cp);
    if (!valid) {
      out.push_back('?');
      continue;
    }

    if (cp == '\r') {
      if (pos < input.size() && input[pos] == '\n') {
        pos += 1;
      }
      out.push_back('\n');
      continue;
    }
    if (cp == '\n') {
      out.push_back('\n');
      continue;
    }
    if (cp == '\t') {
      out.push_back(' ');
      continue;
    }
    if (cp < 0x20 || cp == 0x7F) {
      continue;  // Ignore non-printable ASCII control chars
    }
    // Narrow/special Unicode spaces -> regular ASCII space so wrapping treats them as word breaks
    if (cp == 0x00A0 || cp == 0x202F || cp == 0x2009 || cp == 0x200A || cp == 0x2002 || cp == 0x2003) {
      out.push_back(' ');
      continue;
    }

    if (hasGlyph && hasGlyph(cp)) {
      appendUtf8(out, cp);
      continue;
    }

    // Local fallbacks for missing glyphs (e.g. typographic apostrophe, ligatures, quotes, dashes)
    switch (cp) {
      case 0x0153: out += "oe"; break;   // œ
      case 0x0152: out += "OE"; break;   // Œ
      case 0x0178: out += 'Y'; break;    // Ÿ
      case 0x2018:
      case 0x2019:
      case 0x201A:
      case 0x02BC: out.push_back('\''); break;
      case 0x201C:
      case 0x201D:
      case 0x00AB:
      case 0x00BB: out.push_back('"'); break;
      case 0x2013:
      case 0x2014:
      case 0x2212: out.push_back('-'); break;
      case 0x2026: out += "..."; break;
      case 0x20AC: out += "EUR"; break;
      default:
        out.push_back('?');
        break;
    }
  }
  return out;
}

inline std::string trimSpaces(const std::string& s) {
  size_t start = 0;
  while (start < s.size() && s[start] == ' ') start++;
  size_t end = s.size();
  while (end > start && s[end - 1] == ' ') end--;
  return s.substr(start, end - start);
}

// Collects byte offsets of every UTF-8 codepoint boundary in `s` (including 0 and s.size()).
inline std::vector<size_t> utf8Boundaries(const std::string& s) {
  std::vector<size_t> bounds;
  bounds.push_back(0);
  size_t pos = 0;
  uint32_t cp = 0;
  while (pos < s.size()) {
    nextUtf8Codepoint(s, pos, cp);
    bounds.push_back(pos);
  }
  return bounds;
}

// Truncates `text` at a UTF-8 codepoint boundary and appends `ellipsis` so that
// measureWidth(result) <= maxWidthPx (when maxWidthPx allows at least ellipsis).
inline std::string truncateWithEllipsis(const std::string& text,
                                        int maxWidthPx,
                                        const TextWidthFn& measureWidth,
                                        const std::string& ellipsis = "...") {
  if (maxWidthPx <= 0) return "";
  if (measureWidth(text) <= maxWidthPx) return text;
  if (measureWidth(ellipsis) > maxWidthPx) {
    // Even ellipsis does not fit; return empty rather than overflowing.
    return "";
  }

  const std::vector<size_t> bounds = utf8Boundaries(text);
  // Find largest boundary where trimmed prefix + ellipsis fits within maxWidthPx
  for (size_t i = bounds.size(); i-- > 1;) {
    const size_t cut = bounds[i - 1];
    std::string prefix = text.substr(0, cut);
    while (!prefix.empty() && prefix.back() == ' ') {
      prefix.pop_back();
    }
    const std::string candidate = prefix + ellipsis;
    if (measureWidth(candidate) <= maxWidthPx) {
      return candidate;
    }
  }
  return ellipsis;
}

// Computes disjoint header layout: measures badge from right edge with internal padding,
// reserves its width + minGapPx before placing the title, truncating title if needed.
inline HeaderLayout layoutHeader(int screenWidth,
                                 const std::string& rawTitle,
                                 const std::string& rawBadge,
                                 const TextWidthFn& measureTitle,
                                 const TextWidthFn& measureBadge,
                                 int leftMargin = kHeaderLeftMargin,
                                 int rightMargin = kHeaderRightMargin,
                                 int minGapPx = kHeaderMinGap,
                                 int badgePadX = kBadgePadX,
                                 int badgeY = kBadgeY,
                                 int badgeH = kBadgeHeight) {
  HeaderLayout out;
  out.badge = sanitizeForDisplay(rawBadge);
  const std::string cleanTitle = sanitizeForDisplay(rawTitle);

  const int badgeTextW = std::max(0, measureBadge(out.badge));
  out.badgeW = badgeTextW + 2 * badgePadX;
  out.badgeH = badgeH;
  out.badgeY = badgeY;
  out.badgeX = std::max(leftMargin + minGapPx, screenWidth - rightMargin - out.badgeW);
  out.badgeCenterX = out.badgeX + out.badgeW / 2;
  out.badgeCenterY = out.badgeY + out.badgeH / 2;

  out.titleX = leftMargin;
  out.titleMaxWidth = std::max(0, out.badgeX - minGapPx - out.titleX);

  const int fullTitleW = measureTitle(cleanTitle);
  if (fullTitleW <= out.titleMaxWidth) {
    out.title = cleanTitle;
    out.titleWidth = fullTitleW;
    out.titleTruncated = false;
  } else {
    out.title = truncateWithEllipsis(cleanTitle, out.titleMaxWidth, measureTitle, "...");
    out.titleWidth = measureTitle(out.title);
    out.titleTruncated = true;
  }
  return out;
}

// Wraps UTF-8 text into lines fitting within (maxWidthPx, maxHeightPx).
// - Preserves explicit newlines ('\n')
// - Breaks between words first, then between complete UTF-8 codepoints for overlong words
// - Measures spaces and ellipsis using `measureWidth`
// - Never splits a multi-byte UTF-8 character and guarantees forward progress on all inputs
inline WrappedTextLayout layoutWrappedText(const std::string& rawText,
                                           int maxWidthPx,
                                           int maxHeightPx,
                                           int fontHeightPx,
                                           int lineGapPx,
                                           const TextWidthFn& measureWidth,
                                           const GlyphSupportFn& hasGlyph = defaultSttFontSupportsCodepoint,
                                           const std::string& ellipsis = "...") {
  WrappedTextLayout result;
  const int safeFontH = std::max(1, fontHeightPx);
  const int safeGap = std::max(0, lineGapPx);
  result.lineHeight = safeFontH + safeGap;
  if (maxWidthPx <= 0 || maxHeightPx < safeFontH) {
    result.maxLines = 0;
    return result;
  }
  // Strict vertical fit: (maxLines - 1) * lineHeight + safeFontH <= maxHeightPx
  result.maxLines = 1 + (maxHeightPx - safeFontH) / result.lineHeight;

  const std::string clean = sanitizeForDisplay(rawText, hasGlyph);
  if (clean.empty()) {
    return result;
  }

  // Split into paragraphs on '\n'
  std::vector<std::string> paragraphs;
  size_t pStart = 0;
  while (pStart <= clean.size()) {
    const size_t nl = clean.find('\n', pStart);
    if (nl == std::string::npos) {
      paragraphs.push_back(clean.substr(pStart));
      break;
    }
    paragraphs.push_back(clean.substr(pStart, nl - pStart));
    pStart = nl + 1;
  }

  // Trim leading/trailing empty paragraphs only if whole text is whitespace
  bool anyNonSpace = false;
  for (const auto& p : paragraphs) {
    if (!trimSpaces(p).empty()) {
      anyNonSpace = true;
      break;
    }
  }
  if (!anyNonSpace) {
    return result;
  }

  // Wrap every paragraph into unlimited logical lines first, then apply maxLines + ellipsis
  std::vector<std::string> allLines;
  for (size_t pIdx = 0; pIdx < paragraphs.size(); ++pIdx) {
    std::string rem = trimSpaces(paragraphs[pIdx]);
    if (rem.empty()) {
      // Preserve intentional blank line between paragraphs if already started
      if (!allLines.empty() && pIdx + 1 < paragraphs.size()) {
        allLines.push_back("");
      }
      continue;
    }

    while (!rem.empty()) {
      if (measureWidth(rem) <= maxWidthPx) {
        allLines.push_back(rem);
        break;
      }

      // Walk UTF-8 codepoint boundaries to find the longest prefix that fits in maxWidthPx
      size_t pos = 0;
      size_t bestFitEnd = 0;
      size_t lastSpacePos = std::string::npos;
      uint32_t cp = 0;

      while (pos < rem.size()) {
        const size_t charStart = pos;
        nextUtf8Codepoint(rem, pos, cp);
        const std::string prefix = rem.substr(0, pos);
        if (measureWidth(prefix) <= maxWidthPx) {
          bestFitEnd = pos;
          if (cp == ' ') {
            lastSpacePos = charStart;
          }
        } else {
          break;
        }
      }

      size_t cut = 0;
      size_t nextStart = 0;
      if (lastSpacePos != std::string::npos && lastSpacePos > 0) {
        // Word-boundary break
        cut = lastSpacePos;
        nextStart = lastSpacePos + 1;
      } else if (bestFitEnd > 0) {
        // Single word wider than maxWidthPx -> break cleanly at UTF-8 codepoint boundary
        cut = bestFitEnd;
        nextStart = bestFitEnd;
      } else {
        // Even first codepoint exceeds maxWidthPx -> take 1 codepoint to guarantee progress
        size_t oneEnd = 0;
        nextUtf8Codepoint(rem, oneEnd, cp);
        cut = oneEnd;
        nextStart = oneEnd;
      }

      std::string line = rem.substr(0, cut);
      while (!line.empty() && line.back() == ' ') line.pop_back();
      allLines.push_back(line);

      while (nextStart < rem.size() && rem[nextStart] == ' ') nextStart++;
      rem = (nextStart < rem.size()) ? rem.substr(nextStart) : std::string();
    }
  }

  if (static_cast<int>(allLines.size()) <= result.maxLines) {
    result.lines = std::move(allLines);
    result.truncated = false;
    return result;
  }

  result.truncated = true;
  result.lines.assign(allLines.begin(), allLines.begin() + result.maxLines);
  std::string& lastLine = result.lines.back();
  // Ensure lastLine + ellipsis fits within maxWidthPx without splitting any UTF-8 character
  if (measureWidth(lastLine + ellipsis) <= maxWidthPx) {
    lastLine += ellipsis;
  } else {
    lastLine = truncateWithEllipsis(lastLine, maxWidthPx, measureWidth, ellipsis);
  }
  return result;
}

}  // namespace stt_layout
}  // namespace vkstudio
