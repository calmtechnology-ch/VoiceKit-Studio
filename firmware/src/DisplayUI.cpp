#include "DisplayUI.h"
#include <M5Unified.h>

namespace vkstudio {

namespace {

// Palette claire / moderne cohérente avec l'interface Web (RGB565)
constexpr uint16_t kColorBg = 0xF7BE;         // Gris très clair (#F1F5F9)
constexpr uint16_t kColorCard = 0xFFFF;       // Blanc (#FFFFFF)
constexpr uint16_t kColorBorder = 0xDEFB;     // Bordure douce (#CBD5E1)
constexpr uint16_t kColorText = 0x10A3;       // Slate foncé (#0F172A)
constexpr uint16_t kColorMuted = 0x6B6D;      // Gris texte (#64748B)
constexpr uint16_t kColorPrimary = 0x233D;    // Bleu principal (#2563EB)
constexpr uint16_t kColorGreen = 0x154A;      // Vert opérationnel (#16A34A)
constexpr uint16_t kColorOrange = 0xEC61;     // Orange avertissement (#EA580C)
constexpr uint16_t kColorRed = 0xD945;        // Rouge erreur / STOP (#DC2626)
constexpr uint16_t kColorDisabled = 0x9CF3;   // Gris désactivé (#94A3B8)

// Géométrie tactile 320x240 (orientation paysage native rotation 0 sur CoreS3)
constexpr int16_t kMainBtnX = 14;
constexpr int16_t kMainBtnY = 160;
constexpr int16_t kMainBtnW = 204;
constexpr int16_t kMainBtnH = 66;

constexpr int16_t kStopBtnX = 228;
constexpr int16_t kStopBtnY = 160;
constexpr int16_t kStopBtnW = 78;
constexpr int16_t kStopBtnH = 66;

bool hitRect(int16_t tx, int16_t ty, int16_t x, int16_t y, int16_t w, int16_t h) {
  return tx >= x && tx <= (x + w) && ty >= y && ty <= (y + h);
}

uint16_t stateColor(DisplayState state) {
  switch (state) {
    case DisplayState::READY:           return kColorGreen;
    case DisplayState::LISTENING:       return kColorPrimary;
    case DisplayState::PROCESSING:      return kColorOrange;
    case DisplayState::SPEAKING:        return kColorPrimary;
    case DisplayState::WIFI_CONNECTING:
    case DisplayState::AI_CONNECTING:
    case DisplayState::BOOTING:         return kColorOrange;
    case DisplayState::ERROR:           return kColorRed;
    case DisplayState::OFFLINE:
    default:                            return kColorMuted;
  }
}

}  // namespace

const char* DisplayUI::displayStateToCode(DisplayState state) {
  switch (state) {
    case DisplayState::BOOTING:         return "BOOTING";
    case DisplayState::WIFI_CONNECTING: return "WIFI_CONNECTING";
    case DisplayState::AI_CONNECTING:   return "AI_CONNECTING";
    case DisplayState::READY:           return "READY";
    case DisplayState::LISTENING:       return "LISTENING";
    case DisplayState::PROCESSING:      return "PROCESSING";
    case DisplayState::SPEAKING:        return "SPEAKING";
    case DisplayState::ERROR:           return "ERROR";
    case DisplayState::OFFLINE:
    default:                            return "OFFLINE";
  }
}

const char* DisplayUI::displayStateToFrench(DisplayState state) {
  switch (state) {
    case DisplayState::BOOTING:         return "DEMARRAGE";
    case DisplayState::WIFI_CONNECTING: return "CONNEXION WIFI";
    case DisplayState::AI_CONNECTING:   return "CONNEXION IA";
    case DisplayState::READY:           return "PRET";
    case DisplayState::LISTENING:       return "ECOUTE";
    case DisplayState::PROCESSING:      return "TRAITEMENT";
    case DisplayState::SPEAKING:        return "REPONSE";
    case DisplayState::ERROR:           return "ERREUR";
    case DisplayState::OFFLINE:
    default:                            return "HORS LIGNE";
  }
}

void DisplayUI::begin(std::function<void()> onMainButton, std::function<void()> onStopButton) {
  onMainButton_ = std::move(onMainButton);
  onStopButton_ = std::move(onStopButton);

  // Règle M5Stack CoreS3 (dalle ILI9342) : paysage natif 320x240 à rotation 0
  M5.Display.setRotation(0);
  M5.Display.setBrightness(190);
  M5.Display.setTextDatum(top_left);
  M5.Display.fillScreen(kColorBg);
  renderedOnce_ = false;
}

bool DisplayUI::hasChanged(const DisplayViewModel& vm) const {
  if (!renderedOnce_) return true;
  return vm.assistantName != lastVm_.assistantName ||
         vm.provider != lastVm_.provider ||
         vm.voice != lastVm_.voice ||
         vm.volume != lastVm_.volume ||
         vm.muted != lastVm_.muted ||
         vm.wifiConnected != lastVm_.wifiConnected ||
         vm.sessionLabel != lastVm_.sessionLabel ||
         vm.infoLine != lastVm_.infoLine ||
         vm.state != lastVm_.state;
}

void DisplayUI::update(const DisplayViewModel& vm) {
  if (!hasChanged(vm)) return;
  lastVm_ = vm;
  renderedOnce_ = true;
  renderFull(vm);
}

void DisplayUI::renderFull(const DisplayViewModel& vm) {
  M5.Display.startWrite();
  M5.Display.fillScreen(kColorBg);
  drawHeader(vm);
  drawStatusArea(vm);
  drawButtons(vm);
  M5.Display.endWrite();
}

void DisplayUI::drawHeader(const DisplayViewModel& vm) {
  M5.Display.fillRoundRect(10, 8, 300, 38, 8, kColorCard);
  M5.Display.drawRoundRect(10, 8, 300, 38, 8, kColorBorder);

  // Nom de l'assistant
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.setTextSize(2);
  M5.Display.setCursor(20, 19);
  String name = vm.assistantName;
  if (name.length() > 12) name = name.substring(0, 12);
  M5.Display.print(name);

  // Indicateur Wi-Fi (pastille + texte)
  uint16_t wifiCol = vm.wifiConnected ? kColorGreen : kColorRed;
  M5.Display.fillCircle(206, 27, 5, wifiCol);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorMuted, kColorCard);
  M5.Display.setCursor(216, 23);
  M5.Display.print(vm.wifiConnected ? "WiFi" : "NoWiFi");

  // Badge fournisseur
  String prov = (vm.provider == "openai") ? "OpenAI" : "Gemini";
  M5.Display.fillRoundRect(256, 16, 48, 22, 6, kColorPrimary);
  M5.Display.setTextColor(kColorCard, kColorPrimary);
  M5.Display.setCursor(262, 23);
  M5.Display.print(prov);
}

void DisplayUI::drawStatusArea(const DisplayViewModel& vm) {
  M5.Display.fillRoundRect(10, 54, 300, 96, 10, kColorCard);
  M5.Display.drawRoundRect(10, 54, 300, 96, 10, kColorBorder);

  // Pastille & état principal
  uint16_t badgeCol = stateColor(vm.state);
  M5.Display.fillRoundRect(22, 64, 156, 28, 8, badgeCol);
  M5.Display.setTextColor(kColorCard, badgeCol);
  M5.Display.setTextSize(2);
  M5.Display.setTextDatum(middle_center);
  M5.Display.drawString(displayStateToFrench(vm.state), 100, 78);

  // Volume à droite
  M5.Display.setTextDatum(middle_right);
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.setTextSize(2);
  String volStr = vm.muted ? "MUET" : (String("Vol ") + String(vm.volume) + "%");
  M5.Display.drawString(volStr, 298, 78);

  // Ligne voix & session
  M5.Display.setTextDatum(top_left);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorMuted, kColorCard);
  M5.Display.setCursor(22, 104);
  M5.Display.printf("Voix : %s   |   Session : %s",
                    vm.voice.c_str(),
                    vm.sessionLabel.c_str());

  // Ligne d'information / erreur courte
  M5.Display.setCursor(22, 124);
  M5.Display.setTextColor((vm.state == DisplayState::ERROR) ? kColorRed : kColorText, kColorCard);
  String info = vm.infoLine;
  if (info.length() > 44) info = info.substring(0, 44);
  M5.Display.print(info.isEmpty() ? "Touchez PARLER pour dialoguer" : info);
}

void DisplayUI::drawButtons(const DisplayViewModel& vm) {
  // Bouton principal adaptatif selon l'état
  const char* mainLabel = "PARLER";
  uint16_t mainColor = kColorPrimary;

  if (vm.state == DisplayState::LISTENING) {
    mainLabel = "TERMINER";
    mainColor = kColorGreen;
  } else if (vm.state == DisplayState::SPEAKING) {
    mainLabel = "STOP";
    mainColor = kColorRed;
  } else if (vm.state == DisplayState::PROCESSING) {
    mainLabel = "TRAITEMENT";
    mainColor = kColorOrange;
  } else if (vm.state != DisplayState::READY) {
    mainLabel = "INDISPO";
    mainColor = kColorDisabled;
  }

  M5.Display.fillRoundRect(kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH, 12, mainColor);
  M5.Display.setTextColor(kColorCard, mainColor);
  M5.Display.setTextSize(2);
  M5.Display.setTextDatum(middle_center);
  M5.Display.drawString(mainLabel, kMainBtnX + kMainBtnW / 2, kMainBtnY + kMainBtnH / 2);

  // Bouton STOP prioritaire dédié
  M5.Display.fillRoundRect(kStopBtnX, kStopBtnY, kStopBtnW, kStopBtnH, 12, kColorRed);
  M5.Display.setTextColor(kColorCard, kColorRed);
  M5.Display.drawString("STOP", kStopBtnX + kStopBtnW / 2, kStopBtnY + kStopBtnH / 2);

  M5.Display.setTextDatum(top_left);
}

void DisplayUI::pollTouch() {
  if (M5.Touch.getCount() == 0) {
    wasTouching_ = false;
    return;
  }

  auto detail = M5.Touch.getDetail(0);
  if (!detail.isPressed()) {
    wasTouching_ = false;
    return;
  }

  if (wasTouching_) return;
  wasTouching_ = true;

  uint32_t now = millis();
  if (now - lastTouchActionMs_ < 140) return;
  lastTouchActionMs_ = now;

  int16_t tx = detail.x;
  int16_t ty = detail.y;

  if (hitRect(tx, ty, kStopBtnX, kStopBtnY, kStopBtnW, kStopBtnH)) {
    if (onStopButton_) onStopButton_();
    return;
  }

  if (hitRect(tx, ty, kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH)) {
    if (lastVm_.state == DisplayState::SPEAKING) {
      if (onStopButton_) onStopButton_();
    } else if (onMainButton_) {
      onMainButton_();
    }
  }
}

}  // namespace vkstudio
