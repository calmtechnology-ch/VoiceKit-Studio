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
constexpr uint16_t kColorTurquoise = 0x0596;  // Turquoise VoiceKit (#00B4B4)
constexpr uint16_t kColorGreen = 0x154A;      // Vert opérationnel (#16A34A)
constexpr uint16_t kColorOrange = 0xEC61;     // Orange avertissement (#EA580C)
constexpr uint16_t kColorRed = 0xD945;        // Rouge erreur / STOP (#DC2626)
constexpr uint16_t kColorDisabled = 0x9CF3;   // Gris désactivé (#94A3B8)

// Géométrie tactile 320x240 (orientation paysage native rotation 0 sur CoreS3)
// Bouton contextuel unique centré horizontalement (296 x 70 px)
constexpr int16_t kMainBtnX = 12;
constexpr int16_t kMainBtnY = 160;
constexpr int16_t kMainBtnW = 296;
constexpr int16_t kMainBtnH = 70;
constexpr int16_t kMainBtnRadius = 12;

bool hitRect(int16_t tx, int16_t ty, int16_t x, int16_t y, int16_t w, int16_t h) {
  return tx >= x && tx <= (x + w) && ty >= y && ty <= (y + h);
}

uint16_t stateColor(DisplayState state) {
  switch (state) {
    case DisplayState::READY:           return kColorGreen;
    case DisplayState::LISTENING:       return kColorPrimary;
    case DisplayState::PROCESSING:      return kColorOrange;
    case DisplayState::SPEAKING:        return kColorRed;
    case DisplayState::WIFI_CONNECTING:
    case DisplayState::AI_CONNECTING:
    case DisplayState::BOOTING:         return kColorOrange;
    case DisplayState::ERROR:           return kColorRed;
    case DisplayState::OFFLINE:
    default:                            return kColorMuted;
  }
}

const char* defaultInfoForState(DisplayState state) {
  switch (state) {
    case DisplayState::READY:           return "Touchez PARLER pour dialoguer";
    case DisplayState::LISTENING:       return "Parlez puis touchez TERMINER";
    case DisplayState::PROCESSING:      return "Preparation de la reponse...";
    case DisplayState::SPEAKING:        return "Reponse vocale en cours";
    case DisplayState::BOOTING:         return "Demarrage de l'assistant...";
    case DisplayState::WIFI_CONNECTING: return "Connexion au reseau Wi-Fi...";
    case DisplayState::AI_CONNECTING:   return "Connexion a l'assistant...";
    case DisplayState::ERROR:           return "Une erreur est survenue";
    case DisplayState::OFFLINE:
    default:                            return "Assistant hors ligne";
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
    case DisplayState::BOOTING:         return "CONNEXION";
    case DisplayState::WIFI_CONNECTING: return "CONNEXION";
    case DisplayState::AI_CONNECTING:   return "CONNEXION";
    case DisplayState::READY:           return "PRET";
    case DisplayState::LISTENING:       return "ECOUTE";
    case DisplayState::PROCESSING:      return "TRAITEMENT";
    case DisplayState::SPEAKING:        return "REPONSE";
    case DisplayState::ERROR:           return "ERREUR";
    case DisplayState::OFFLINE:
    default:                            return "HORS LIGNE";
  }
}

ContextualButtonSpec DisplayUI::resolveContextualButton(const DisplayViewModel& vm) {
  switch (vm.state) {
    case DisplayState::READY:
      return {"PARLER", kColorGreen, true, MainButtonAction::START_CAPTURE};
    case DisplayState::LISTENING:
      return {"TERMINER", kColorPrimary, true, MainButtonAction::FINISH_CAPTURE};
    case DisplayState::PROCESSING:
      return {"ANNULER", kColorOrange, true, MainButtonAction::INTERRUPT_STOP};
    case DisplayState::SPEAKING:
      return {"STOP", kColorRed, true, MainButtonAction::INTERRUPT_STOP};
    case DisplayState::BOOTING:
    case DisplayState::WIFI_CONNECTING:
    case DisplayState::AI_CONNECTING:
      return {"CONNEXION...", kColorDisabled, false, MainButtonAction::NONE};
    case DisplayState::ERROR:
      if (vm.canRecoverError) {
        return {"REESSAYER", kColorOrange, true, MainButtonAction::RECOVER_ERROR};
      }
      return {"INDISPONIBLE", kColorDisabled, false, MainButtonAction::NONE};
    case DisplayState::OFFLINE:
    default:
      return {"INDISPONIBLE", kColorDisabled, false, MainButtonAction::NONE};
  }
}

void DisplayUI::begin(std::function<void()> onMainButton,
                      std::function<void()> onStopButton,
                      std::function<void()> onSetupButton) {
  onMainButton_ = std::move(onMainButton);
  onStopButton_ = std::move(onStopButton);
  onSetupButton_ = std::move(onSetupButton);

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
         vm.infoLine != lastVm_.infoLine ||
         vm.canRecoverError != lastVm_.canRecoverError ||
         vm.state != lastVm_.state ||
         vm.setupState != lastVm_.setupState ||
         vm.setupInfoLine != lastVm_.setupInfoLine ||
         vm.authReason != lastVm_.authReason;
}

void DisplayUI::update(const DisplayViewModel& vm) {
  if (!hasChanged(vm)) return;
  lastVm_ = vm;
  renderedOnce_ = true;
  if (vm.setupState != SetupUiState::NONE) {
    renderSetupScreen(vm);
  } else {
    renderFull(vm);
  }
}

void DisplayUI::renderSetupScreen(const DisplayViewModel& vm) {
  M5.Display.startWrite();
  M5.Display.fillScreen(kColorBg);

  // En-tête VoiceKit turquoise
  M5.Display.fillRoundRect(12, 8, 296, 36, 8, kColorTurquoise);
  M5.Display.setTextColor(kColorCard, kColorTurquoise);
  M5.Display.setTextSize(2);
  M5.Display.setTextDatum(middle_center);
  M5.Display.drawString("VoiceKit", 160, 26);

  // Carte centrale
  M5.Display.fillRoundRect(12, 52, 296, 100, 10, kColorCard);
  M5.Display.drawRoundRect(12, 52, 296, 100, 10, kColorBorder);

  const char* title = "Bienvenue !";
  String line1 = "Connecte-moi a VoiceKit Studio";
  String line2 = "pour commencer.";
  const char* btnLabel = "Configuration USB";
  uint16_t btnColor = kColorTurquoise;
  bool btnEnabled = true;

  switch (vm.setupState) {
    case SetupUiState::WAITING_PC:
      title = "Pret pour le PC";
      line1 = "Ouvre VoiceKit Studio sur ton PC";
      line2 = "pour configurer ton assistant.";
      btnLabel = "Configuration USB active";
      btnColor = kColorGreen;
      break;
    case SetupUiState::AUTHORIZING:
      title = "Autorisation USB";
      line1 = vm.authReason.isEmpty() ? "Confirmation requise sur CoreS3" : vm.authReason;
      line2 = "Touche le bouton pour confirmer.";
      btnLabel = "AUTORISER";
      btnColor = kColorGreen;
      break;
    case SetupUiState::RECEIVING:
      title = "Reception...";
      line1 = vm.setupInfoLine.isEmpty() ? "Reception des parametres..." : vm.setupInfoLine;
      line2 = "Laisse le cable USB branche.";
      btnLabel = "PATIENTER...";
      btnColor = kColorDisabled;
      btnEnabled = false;
      break;
    case SetupUiState::WIFI_CONNECTING:
      title = "Connexion Wi-Fi";
      line1 = "Verification du reseau Wi-Fi...";
      line2 = "Laisse le cable USB branche.";
      btnLabel = "CONNEXION...";
      btnColor = kColorOrange;
      btnEnabled = false;
      break;
    case SetupUiState::AI_CHECKING:
      title = "Service IA";
      line1 = "Verification de la cle API...";
      line2 = "Ne debranche pas le CoreS3.";
      btnLabel = "VERIFICATION...";
      btnColor = kColorPrimary;
      btnEnabled = false;
      break;
    case SetupUiState::DONE:
      title = "Configuration terminee";
      line1 = "Ton assistant est pret !";
      line2 = "Demarrage de l'interface...";
      btnLabel = "PRET";
      btnColor = kColorGreen;
      btnEnabled = false;
      break;
    case SetupUiState::ERROR:
      title = "Erreur";
      line1 = vm.setupInfoLine.isEmpty() ? "Une erreur est survenue." : vm.setupInfoLine;
      line2 = "Reessaie depuis VoiceKit Studio.";
      btnLabel = "Configuration USB";
      btnColor = kColorOrange;
      break;
    case SetupUiState::SETUP_REQUIRED:
    default:
      break;
  }

  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.setTextSize(2);
  M5.Display.setTextDatum(middle_center);
  M5.Display.drawString(title, 160, 76);

  M5.Display.setTextColor(kColorMuted, kColorCard);
  M5.Display.setTextSize(1);
  if (line1.length() > 42) line1 = line1.substring(0, 42);
  if (line2.length() > 42) line2 = line2.substring(0, 42);
  M5.Display.drawString(line1, 160, 108);
  M5.Display.drawString(line2, 160, 128);

  // Bouton tactile principal
  M5.Display.fillRoundRect(kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH, kMainBtnRadius, btnColor);
  if (!btnEnabled) {
    M5.Display.drawRoundRect(kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH, kMainBtnRadius, kColorBorder);
  }
  M5.Display.setTextColor(kColorCard, btnColor);
  M5.Display.setTextSize(2);
  M5.Display.drawString(btnLabel, kMainBtnX + kMainBtnW / 2, kMainBtnY + kMainBtnH / 2);
  M5.Display.setTextDatum(top_left);

  M5.Display.endWrite();
}

void DisplayUI::renderFull(const DisplayViewModel& vm) {
  M5.Display.startWrite();
  M5.Display.fillScreen(kColorBg);
  drawHeader(vm);
  drawStatusArea(vm);
  drawMainButton(vm);
  M5.Display.endWrite();
}

void DisplayUI::drawHeader(const DisplayViewModel& vm) {
  M5.Display.fillRoundRect(12, 8, 296, 38, 8, kColorCard);
  M5.Display.drawRoundRect(12, 8, 296, 38, 8, kColorBorder);

  // Nom de l'assistant
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.setTextSize(2);
  M5.Display.setCursor(22, 19);
  String name = vm.assistantName;
  if (name.length() > 12) name = name.substring(0, 12);
  M5.Display.print(name);

  // Indicateur Wi-Fi (pastille + texte)
  uint16_t wifiCol = vm.wifiConnected ? kColorGreen : kColorRed;
  M5.Display.fillCircle(204, 27, 5, wifiCol);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorMuted, kColorCard);
  M5.Display.setCursor(214, 23);
  M5.Display.print(vm.wifiConnected ? "WiFi" : "NoWiFi");

  // Badge fournisseur actif
  String prov = (vm.provider == "openai") ? "OpenAI" : "Gemini";
  M5.Display.fillRoundRect(254, 16, 48, 22, 6, kColorPrimary);
  M5.Display.setTextColor(kColorCard, kColorPrimary);
  M5.Display.setCursor(260, 23);
  M5.Display.print(prov);
}

void DisplayUI::drawStatusArea(const DisplayViewModel& vm) {
  M5.Display.fillRoundRect(12, 54, 296, 98, 10, kColorCard);
  M5.Display.drawRoundRect(12, 54, 296, 98, 10, kColorBorder);

  // Pastille & état de conversation
  uint16_t badgeCol = stateColor(vm.state);
  M5.Display.fillRoundRect(22, 64, 156, 30, 8, badgeCol);
  M5.Display.setTextColor(kColorCard, badgeCol);
  M5.Display.setTextSize(2);
  M5.Display.setTextDatum(middle_center);
  M5.Display.drawString(displayStateToFrench(vm.state), 100, 79);

  // Volume à droite
  M5.Display.setTextDatum(middle_right);
  M5.Display.setTextColor(kColorText, kColorCard);
  M5.Display.setTextSize(2);
  String volStr = vm.muted ? "MUET" : (String("Vol ") + String(vm.volume) + "%");
  M5.Display.drawString(volStr, 296, 79);

  // Nom de la voix (espace libéré : meilleure lisibilité, aucune donnée technique interne)
  M5.Display.setTextDatum(top_left);
  M5.Display.setTextSize(1);
  M5.Display.setTextColor(kColorMuted, kColorCard);
  M5.Display.setCursor(22, 106);
  M5.Display.print("Voix : ");
  M5.Display.setTextColor(kColorText, kColorCard);
  String voiceName = vm.voice;
  if (voiceName.length() > 26) voiceName = voiceName.substring(0, 26);
  M5.Display.print(voiceName);

  // Ligne d'information utilisateur claire
  M5.Display.setCursor(22, 127);
  M5.Display.setTextColor((vm.state == DisplayState::ERROR) ? kColorRed : kColorMuted, kColorCard);
  String info = vm.infoLine;
  info.trim();
  if (info.isEmpty()) {
    info = defaultInfoForState(vm.state);
  }
  if (info.length() > 42) info = info.substring(0, 42);
  M5.Display.print(info);
}

void DisplayUI::drawMainButton(const DisplayViewModel& vm) {
  const ContextualButtonSpec spec = resolveContextualButton(vm);

  M5.Display.fillRoundRect(kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH, kMainBtnRadius, spec.color);
  if (!spec.enabled) {
    M5.Display.drawRoundRect(kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH, kMainBtnRadius, kColorBorder);
  }

  M5.Display.setTextColor(kColorCard, spec.color);
  M5.Display.setTextSize(3);
  M5.Display.setTextDatum(middle_center);
  M5.Display.drawString(spec.label, kMainBtnX + kMainBtnW / 2, kMainBtnY + kMainBtnH / 2);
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

  // Un doigt maintenu ne déclenche jamais l'action de l'état suivant
  if (wasTouching_) return;
  wasTouching_ = true;

  uint32_t now = millis();
  if (now - lastTouchActionMs_ < 140) return;
  lastTouchActionMs_ = now;

  int16_t tx = detail.x;
  int16_t ty = detail.y;

  if (!hitRect(tx, ty, kMainBtnX, kMainBtnY, kMainBtnW, kMainBtnH)) {
    return;
  }

  // En mode configuration ou autorisation USB, le bouton tactile déclenche le gestionnaire dédié
  if (lastVm_.setupState != SetupUiState::NONE) {
    if (onSetupButton_) onSetupButton_();
    return;
  }

  // Même logique que le dessin pour garantir la cohérence visuelle / action
  const ContextualButtonSpec spec = resolveContextualButton(lastVm_);
  if (!spec.enabled) return;

  switch (spec.action) {
    case MainButtonAction::START_CAPTURE:
    case MainButtonAction::FINISH_CAPTURE:
      if (onMainButton_) onMainButton_();
      break;
    case MainButtonAction::INTERRUPT_STOP:
    case MainButtonAction::RECOVER_ERROR:
      if (onStopButton_) onStopButton_();
      break;
    case MainButtonAction::NONE:
    default:
      break;
  }
}

}  // namespace vkstudio
