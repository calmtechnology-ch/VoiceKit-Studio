#include <cassert>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

#include "../../firmware/include/SttFont.h"
#include "../../firmware/include/SttTextLayout.h"

namespace {

using namespace vkstudio::stt_layout;
using namespace vkstudio::stt_fonts;

const lgfx::GFXglyph* lookupGlyph(const lgfx::GFXfont& font, uint32_t cp) {
  if (cp > 0xFFFF) return nullptr;
  const uint16_t u = static_cast<uint16_t>(cp);
  if (u < font.first || u > font.last) return nullptr;
  if (font.range_num == 0) {
    return &font.glyph[u - font.first];
  }
  for (uint16_t i = 0; i < font.range_num; ++i) {
    if (u >= font.range[i].start && u <= font.range[i].end) {
      return &font.glyph[u - font.range[i].start + font.range[i].base];
    }
  }
  return nullptr;
}

// Simulates M5.Display text state to verify inherited setTextSize(1/2/3) is neutralized.
struct SimulatedDisplayState {
  float textSizeX = 1.0f;
  float textSizeY = 1.0f;
  const lgfx::GFXfont* font = nullptr;
  bool textWrapX = true;
  int textPadding = 0;
  bool clipped = false;

  void setInheritedSize(int s) {
    textSizeX = static_cast<float>(s);
    textSizeY = static_cast<float>(s);
  }

  void applyDemoStyle(const lgfx::GFXfont* f) {
    font = f;
    textSizeX = 1.0f;
    textSizeY = 1.0f;
    textWrapX = false;
    textPadding = 0;
    clipped = false;
  }

  void restoreCompatibleState() {
    font = nullptr;  // Font0
    textSizeX = 1.0f;
    textSizeY = 1.0f;
    textWrapX = true;
    textPadding = 0;
    clipped = false;
  }

  int textWidth(const std::string& utf8) const {
    assert(font != nullptr);
    int w = 0;
    size_t pos = 0;
    uint32_t cp = 0;
    while (pos < utf8.size()) {
      nextUtf8Codepoint(utf8, pos, cp);
      const lgfx::GFXglyph* g = lookupGlyph(*font, cp);
      if (!g) g = lookupGlyph(*font, 0x20);
      if (g) {
        w += static_cast<int>(g->xAdvance * textSizeX);
      }
    }
    return w;
  }

  int fontHeight() const {
    assert(font != nullptr);
    return static_cast<int>(font->yAdvance * textSizeY);
  }
};

void assertRegionsDisjoint() {
  // Header: x 0..319, y 0..39
  assert(kHeaderRect.x == 0 && kHeaderRect.right() == 319);
  assert(kHeaderRect.y == 0 && kHeaderRect.bottom() == 39);
  // Card: x 10..309, y 44..199
  assert(kCardRect.x == 10 && kCardRect.right() == 309);
  assert(kCardRect.y == 44 && kCardRect.bottom() == 199);
  // Text area strictly inside card: x 20..299, y 54..189
  assert(kTextRect.x == 20 && kTextRect.right() == 299);
  assert(kTextRect.y == 54 && kTextRect.bottom() == 189);
  assert(kTextRect.x > kCardRect.x && kTextRect.right() < kCardRect.right());
  assert(kTextRect.y > kCardRect.y && kTextRect.bottom() < kCardRect.bottom());
  // Mic bar strictly below card: x 20..299, y 212..221
  assert(kMicBarRect.x == 20 && kMicBarRect.right() == 299);
  assert(kMicBarRect.y == 212 && kMicBarRect.bottom() == 221);
  assert(kHeaderRect.bottom() < kCardRect.y);
  assert(kCardRect.bottom() < kMicBarRect.y);
  assert(kMicBarRect.bottom() < kScreenHeight);
}

void testRequiredFrenchGlyphsPresent() {
  const std::string required =
      "àâçéèêëîïôùûüÉÀœŒ'’\"«»€…–—";
  for (const lgfx::GFXfont* font : {&kSttFontUi14, &kSttFontBody18}) {
    size_t pos = 0;
    uint32_t cp = 0;
    while (pos < required.size()) {
      const bool ok = nextUtf8Codepoint(required, pos, cp);
      assert(ok);
      assert(defaultSttFontSupportsCodepoint(cp));
      const lgfx::GFXglyph* g = lookupGlyph(*font, cp);
      assert(g != nullptr);
      assert(g->xAdvance > 0);
      assert(g->width > 0 && g->height > 0);
    }
  }
}

void testReferenceSentences() {
  SimulatedDisplayState disp;
  disp.applyDemoStyle(&kSttFontBody18);
  auto measure = [&](const std::string& s) { return disp.textWidth(s); };
  const int fontH = std::max(disp.fontHeight(), kBody18BBoxHeight);

  const std::string ref1 = "Bonjour, je m'appelle Philippe et j'habite à Genève.";
  const WrappedTextLayout l1 =
      layoutWrappedText(ref1, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure);
  assert(!l1.truncated);
  assert(l1.lines.size() >= 2 && l1.lines.size() <= static_cast<size_t>(l1.maxLines));
  assert(l1.lineHeight == fontH + kBodyLineGap);
  std::string joined1;
  for (size_t i = 0; i < l1.lines.size(); ++i) {
    assert(isValidUtf8(l1.lines[i]));
    assert(measure(l1.lines[i]) <= kTextRect.w);
    const int lineBottom = kTextRect.y + static_cast<int>(i) * l1.lineHeight + fontH - 1;
    assert(lineBottom <= kTextRect.bottom());
    if (i > 0) joined1 += " ";
    joined1 += l1.lines[i];
  }
  assert(joined1 == ref1);  // Full text preserved including à and è

  const std::string ref2 = "Bonjour, je m'appelle Philippe et j'habite à Genève, en Suisse.";
  const WrappedTextLayout l2 =
      layoutWrappedText(ref2, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure);
  assert(!l2.truncated);
  std::string joined2;
  for (size_t i = 0; i < l2.lines.size(); ++i) {
    assert(isValidUtf8(l2.lines[i]));
    assert(measure(l2.lines[i]) <= kTextRect.w);
    if (i > 0) joined2 += " ";
    joined2 += l2.lines[i];
  }
  assert(joined2 == ref2);
}

void testTypographicSentenceAndFallbacks() {
  SimulatedDisplayState disp;
  disp.applyDemoStyle(&kSttFontBody18);
  auto measure = [&](const std::string& s) { return disp.textWidth(s); };
  const int fontH = std::max(disp.fontHeight(), kBody18BBoxHeight);

  const std::string s = "À Genève, j’aime l’été. Ça coûte 25 francs.";
  const WrappedTextLayout l =
      layoutWrappedText(s, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure);
  assert(!l.truncated);
  std::string joined;
  for (size_t i = 0; i < l.lines.size(); ++i) {
    assert(isValidUtf8(l.lines[i]));
    assert(measure(l.lines[i]) <= kTextRect.w);
    if (i > 0) joined += " ";
    joined += l.lines[i];
  }
  assert(joined == s);

  // Test local fallback when a font lacks œ and ’
  auto asciiPlusLatin1Only = [](uint32_t cp) {
    return (cp >= 0x20 && cp <= 0x7E) || (cp >= 0xA0 && cp <= 0xFF);
  };
  const std::string fallbackOut =
      sanitizeForDisplay("Un cœur d’or à Genève — 10 €", asciiPlusLatin1Only);
  assert(fallbackOut == "Un coeur d'or à Genève - 10 EUR");
}

void testEdgeCasesUtf8AndTruncation() {
  SimulatedDisplayState disp;
  disp.applyDemoStyle(&kSttFontBody18);
  auto measure = [&](const std::string& s) { return disp.textWidth(s); };
  const int fontH = std::max(disp.fontHeight(), kBody18BBoxHeight);

  // 1. Empty and whitespace-only strings
  assert(layoutWrappedText("", kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure).lines.empty());
  assert(layoutWrappedText("   \n  ", kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure).lines.empty());

  // 2. Long unbreakable word with accented characters at boundaries
  const std::string longWord =
      "ÉléphantiasisGenèveétéééééééééééééééééééééééééééééééééééééééééé";
  const WrappedTextLayout lw =
      layoutWrappedText(longWord, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure);
  assert(lw.lines.size() >= 2);
  for (const auto& line : lw.lines) {
    assert(isValidUtf8(line));
    assert(measure(line) <= kTextRect.w);
  }

  // 3. Multi-paragraph text exceeding maxLines -> truncated cleanly with "..."
  const std::string manyLines =
      "Première ligne à Genève.\n"
      "Deuxième ligne avec été.\n"
      "Troisième ligne avec façade.\n"
      "Quatrième ligne avec cœur.\n"
      "Cinquième ligne avec Noël.\n"
      "Sixième ligne qui dépasse la carte.";
  const WrappedTextLayout lm =
      layoutWrappedText(manyLines, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure);
  assert(lm.truncated);
  assert(static_cast<int>(lm.lines.size()) == lm.maxLines);
  assert(lm.lines.back().size() >= 3 &&
         lm.lines.back().substr(lm.lines.back().size() - 3) == "...");
  for (const auto& line : lm.lines) {
    assert(isValidUtf8(line));
    assert(measure(line) <= kTextRect.w);
  }

  // 4. Invalid UTF-8 byte sequence -> guaranteed progress, valid UTF-8 output
  const std::string invalidUtf8 = std::string("Début ") + "\xFF\xFE\xC3" + " fin à Genève";
  const WrappedTextLayout li =
      layoutWrappedText(invalidUtf8, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measure);
  assert(!li.lines.empty());
  for (const auto& line : li.lines) {
    assert(isValidUtf8(line));
    assert(measure(line) <= kTextRect.w);
  }
}

void testInheritedTextSizes123IdenticalGeometry() {
  const std::string ref = "Bonjour, je m'appelle Philippe et j'habite à Genève.";
  std::vector<WrappedTextLayout> results;
  std::vector<HeaderLayout> headers;

  for (int inherited : {1, 2, 3}) {
    SimulatedDisplayState disp;
    disp.setInheritedSize(inherited);

    // Header measurement after applyDemoStyle
    disp.applyDemoStyle(&kSttFontUi14);
    auto measureUi = [&](const std::string& s) { return disp.textWidth(s); };
    headers.push_back(layoutHeader(kHeaderRect.w, "Dictée vocale", "Terminé", measureUi, measureUi));

    // Body measurement after applyDemoStyle
    disp.applyDemoStyle(&kSttFontBody18);
    auto measureBody = [&](const std::string& s) { return disp.textWidth(s); };
    const int fontH = std::max(disp.fontHeight(), kBody18BBoxHeight);
    results.push_back(layoutWrappedText(ref, kTextRect.w, kTextRect.h, fontH, kBodyLineGap, measureBody));

    // Restore compatible state on exit
    disp.restoreCompatibleState();
    assert(disp.font == nullptr);
    assert(disp.textSizeX == 1.0f && disp.textSizeY == 1.0f);
    assert(disp.textWrapX == true);
    assert(disp.textPadding == 0);
  }

  for (size_t i = 1; i < results.size(); ++i) {
    assert(results[i].lines == results[0].lines);
    assert(results[i].lineHeight == results[0].lineHeight);
    assert(results[i].maxLines == results[0].maxLines);
    assert(headers[i].badgeX == headers[0].badgeX);
    assert(headers[i].badgeW == headers[0].badgeW);
    assert(headers[i].title == headers[0].title);
  }
}

void testHeaderNoCollisionFrEnDictationAndCommands() {
  SimulatedDisplayState disp;
  disp.applyDemoStyle(&kSttFontUi14);
  auto measureUi = [&](const std::string& s) { return disp.textWidth(s); };

  const std::vector<std::string> titles = {
      "Dictée vocale", "Dictation", "Commandes vocales", "Voice Commands"};
  const std::vector<std::string> badges = {
      "Prêt", "Écoute", "Analyse", "Terminé", "Annulé", "Silence", "Erreur",
      "Ready", "Listening", "Analyzing", "Done", "Cancelled", "Error"};

  for (const auto& t : titles) {
    for (const auto& b : badges) {
      const HeaderLayout h = layoutHeader(kHeaderRect.w, t, b, measureUi, measureUi);
      assert(!h.titleTruncated);
      assert(h.title == t);
      assert(h.badge == b);
      assert(h.titleX + h.titleWidth + kHeaderMinGap <= h.badgeX);
      assert(h.badgeX + h.badgeW <= kHeaderRect.w - kHeaderRightMargin);
      assert(h.badgeY >= kHeaderRect.y && h.badgeY + h.badgeH <= kHeaderRect.y + kHeaderRect.h);
    }
  }
}

}  // namespace

int main() {
  assertRegionsDisjoint();
  testRequiredFrenchGlyphsPresent();
  testReferenceSentences();
  testTypographicSentenceAndFallbacks();
  testEdgeCasesUtf8AndTruncation();
  testInheritedTextSizes123IdenticalGeometry();
  testHeaderNoCollisionFrEnDictationAndCommands();
  std::cout << "ALL STT LAYOUT C++ TESTS PASSED" << std::endl;
  return 0;
}
