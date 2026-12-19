/**
 * Générateur d'exemples C++17 réels, minimaux, commentés et compilables
 * sur M5Stack CoreS3 avec VoiceKit v0.6.7.2.
 *
 * - Reflète les paramètres choisis dans Studio (texte, langue, voix, volume, fournisseur)
 * - Échappe rigoureusement toutes les chaînes C++
 * - N'inclut JAMAIS aucune clé API ni aucun mot de passe personnel
 * - Génère également secrets.example.h
 */

import {
  INTERACTIVE_QUIZ_APP_ID,
  PERSONAL_ASSISTANT_APP_ID,
  STT_EXAMPLE_APP_ID,
  TTS_EXAMPLE_APP_ID,
  VOICEKIT_GITHUB_BASE,
  VOICEKIT_LIBRARY_VERSION,
  VOICE_COMMANDS_APP_ID,
} from './applicationRegistry.js';
import { POLITENESS_AFFIXES, VOICE_COMMAND_PHRASES } from './voiceCommandGrammar.js';

export function escapeCppString(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function resolveProviderEnum(provider) {
  return String(provider || 'gemini').toLowerCase() === 'openai'
    ? 'VoiceProviderType::OPENAI'
    : 'VoiceProviderType::GEMINI';
}

function resolveApiKeyMacro(provider) {
  return String(provider || 'gemini').toLowerCase() === 'openai'
    ? 'OPENAI_API_KEY'
    : 'GEMINI_API_KEY';
}

function clampVolume(vol) {
  const n = Number.parseInt(vol, 10);
  if (!Number.isFinite(n)) return 65;
  return Math.max(0, Math.min(100, n));
}

export function generateSecretsExampleHeader() {
  return `// secrets.example.h — Copiez ce fichier vers include/secrets.h
// Ne publiez jamais include/secrets.h dans Git.
#pragma once

#define WIFI_SSID      "YOUR_24GHZ_WIFI_SSID"
#define WIFI_PASSWORD  "YOUR_WIFI_PASSWORD"

// Renseignez la cle correspondant au fournisseur choisi (Gemini ou OpenAI)
#define GEMINI_API_KEY "YOUR_GEMINI_API_KEY"
#define OPENAI_API_KEY "YOUR_OPENAI_API_KEY"
`;
}

function generateTtsCpp(params = {}) {
  const text = escapeCppString(params.text || 'Bonjour, je suis votre assistant vocal.');
  const providerEnum = resolveProviderEnum(params.provider);
  const apiKeyMacro = resolveApiKeyMacro(params.provider);
  const voice = escapeCppString(params.voice || (providerEnum.includes('OPENAI') ? 'coral' : 'Aoede'));
  const language = escapeCppString(params.language || 'fr-FR');
  const volume = clampVolume(params.volume ?? 65);

  return `// VoiceKit v${VOICEKIT_LIBRARY_VERSION} — Exemple TTS (Synthese vocale)
// Adapte depuis examples/MinimalTTS pour M5Stack CoreS3 (ecran paysage natif 320x240)
#include <Arduino.h>
#include <M5Unified.h>
#include <VoiceKit.h>

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

static VoiceKit voice;
static bool s_spokenOnce = false;
static const char* kPhrase = "${text}";

void setup() {
  auto cfg = M5.config();
  cfg.internal_spk = true;
  M5.begin(cfg);
  Serial.begin(115200);

  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
  M5.Display.setTextSize(2);
  M5.Display.drawString("VoiceKit TTS", 12, 16);
  M5.Display.setTextSize(1);
  M5.Display.drawString("Touchez l'ecran pour reecouter / STOP", 12, 48);

  VoiceKitConfig vcfg;
  vcfg.provider = ${providerEnum};
  vcfg.apiKey = ${apiKeyMacro};
  vcfg.voice = "${voice}";
  vcfg.language = "${language}";
  vcfg.volume = ${volume};
  vcfg.wifiMode = WiFiMode::MANAGED_WIFI;
  vcfg.wifiSSID = WIFI_SSID;
  vcfg.wifiPassword = WIFI_PASSWORD;
  vcfg.systemInstruction = VOICEKIT_DEFAULT_TTS_INSTRUCTION;

  voice.onReady([]() {
    Serial.println("[TTS] VoiceKit pret.");
    if (!s_spokenOnce) {
      s_spokenOnce = true;
      voice.say(kPhrase);
    }
  });

  voice.onSpeechStarted([]() { Serial.println("[TTS] Lecture en cours..."); });
  voice.onSpeechFinished([]() { Serial.println("[TTS] Lecture terminee."); });
  voice.onError([](const String& err) { Serial.printf("[TTS] Erreur: %s\\n", err.c_str()); });

  voice.begin(vcfg);
}

void loop() {
  M5.update();
  voice.update();

  auto touch = M5.Touch.getDetail();
  if (touch.wasClicked()) {
    if (voice.isSpeaking()) {
      voice.stop();
    } else if (voice.isReady()) {
      voice.say(kPhrase);
    }
  }
  delay(5);
}
`;
}

function generateSttCpp(params = {}) {
  const providerEnum = resolveProviderEnum(params.provider);
  const apiKeyMacro = resolveApiKeyMacro(params.provider);
  const language = escapeCppString(params.language || 'fr-FR');
  const maxDurationMs = Math.max(3000, Math.min(30000, Number(params.maxDurationSec || 10) * 1000));

  return `// VoiceKit v${VOICEKIT_LIBRARY_VERSION} — Exemple STT (Reconnaissance vocale)
// Adapte depuis examples/MinimalSTT pour M5Stack CoreS3 (micro ES7210 integre)
#include <Arduino.h>
#include <M5Unified.h>
#include <VoiceKit.h>

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

static VoiceKit voice;
static uint32_t s_listenStartedMs = 0;
static constexpr uint32_t kMaxDurationMs = ${maxDurationMs};

static void showStatus(const char* title, const String& body) {
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextColor(TFT_GREENYELLOW, TFT_BLACK);
  M5.Display.setTextSize(2);
  M5.Display.drawString(title, 12, 14);
  M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
  M5.Display.setTextSize(1);
  M5.Display.setCursor(12, 52);
  M5.Display.println(body);
}

void setup() {
  auto cfg = M5.config();
  cfg.internal_mic = true;
  cfg.internal_spk = true;
  M5.begin(cfg);
  Serial.begin(115200);

  showStatus("VoiceKit STT", "Connexion en cours...");

  VoiceKitConfig vcfg;
  vcfg.provider = ${providerEnum};
  vcfg.apiKey = ${apiKeyMacro};
  vcfg.language = "${language}";
  vcfg.wifiMode = WiFiMode::MANAGED_WIFI;
  vcfg.wifiSSID = WIFI_SSID;
  vcfg.wifiPassword = WIFI_PASSWORD;
  vcfg.muteSpeakerDuringSTT = true;
  vcfg.systemInstruction = VOICEKIT_DEFAULT_STT_INSTRUCTION;

  voice.onReady([]() {
    showStatus("STT Pret", "Touchez l'ecran pour demarrer / terminer la dictee.");
  });

  voice.onListeningStarted([]() {
    s_listenStartedMs = millis();
    showStatus("Ecoute...", "Parlez dans le micro du CoreS3 puis touchez l'ecran.");
  });

  voice.onTranscription([](const String& text, bool isFinal) {
    Serial.printf("[STT %s] %s\\n", isFinal ? "FINAL" : "INTERIM", text.c_str());
    showStatus(isFinal ? "Transcription" : "En cours...", text);
  });

  voice.onError([](const String& err) {
    Serial.printf("[STT] Erreur: %s\\n", err.c_str());
    showStatus("Erreur STT", err);
  });

  voice.begin(vcfg);
}

void loop() {
  M5.update();
  voice.update();

  if (voice.isListening() && (millis() - s_listenStartedMs) >= kMaxDurationMs) {
    voice.stopListening();
  }

  auto touch = M5.Touch.getDetail();
  if (touch.wasClicked()) {
    if (voice.isListening()) {
      voice.stopListening();
    } else if (voice.isReady()) {
      voice.listen();
    }
  }
  delay(5);
}
`;
}

function generateAssistantCpp(params = {}) {
  const providerEnum = resolveProviderEnum(params.provider);
  const apiKeyMacro = resolveApiKeyMacro(params.provider);
  const voice = escapeCppString(params.voice || (providerEnum.includes('OPENAI') ? 'coral' : 'Aoede'));
  const language = escapeCppString(params.language || 'fr-FR');
  const volume = clampVolume(params.volume ?? 65);
  const prompt = escapeCppString(
    params.systemPrompt ||
      "Tu es un assistant vocal bienveillant et concis. Reponds en une ou deux phrases maximum."
  );

  return `// VoiceKit v${VOICEKIT_LIBRARY_VERSION} — Assistant vocal bidirectionnel
// Adapte depuis examples/MinimalConversation pour M5Stack CoreS3
#include <Arduino.h>
#include <M5Unified.h>
#include <VoiceKit.h>

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

static VoiceKit voice;

void setup() {
  auto cfg = M5.config();
  cfg.internal_mic = true;
  cfg.internal_spk = true;
  M5.begin(cfg);
  Serial.begin(115200);

  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
  M5.Display.setTextSize(2);
  M5.Display.drawString("Assistant VoiceKit", 12, 16);

  VoiceKitConfig vcfg;
  vcfg.provider = ${providerEnum};
  vcfg.apiKey = ${apiKeyMacro};
  vcfg.voice = "${voice}";
  vcfg.language = "${language}";
  vcfg.volume = ${volume};
  vcfg.enableConversation = true;
  vcfg.conversationInstruction = "${prompt}";
  vcfg.wifiMode = WiFiMode::MANAGED_WIFI;
  vcfg.wifiSSID = WIFI_SSID;
  vcfg.wifiPassword = WIFI_PASSWORD;

  voice.onReady([]() {
    Serial.println("[Assistant] Pret. Touchez l'ecran pour parler.");
  });
  voice.onUserText([](const String& text, bool isFinal) {
    if (isFinal) Serial.printf("[Vous] %s\\n", text.c_str());
  });
  voice.onAssistantText([](const String& text) {
    Serial.printf("[Assistant] %s\\n", text.c_str());
  });
  voice.onError([](const String& err) {
    Serial.printf("[Erreur] %s\\n", err.c_str());
  });

  voice.begin(vcfg);
}

void loop() {
  M5.update();
  voice.update();

  auto touch = M5.Touch.getDetail();
  if (touch.wasClicked()) {
    if (voice.isSpeaking()) {
      voice.stop();
    } else if (voice.isListening()) {
      voice.stopListening();
    } else if (voice.isReady()) {
      voice.listen();
    }
  }
  delay(5);
}
`;
}

function generateVoiceCommandsCpp(params = {}) {
  const providerEnum = resolveProviderEnum(params.provider);
  const apiKeyMacro = resolveApiKeyMacro(params.provider);
  const language = escapeCppString(params.language || 'fr-FR');
  const initialVolume = clampVolume(params.volume ?? 65);

  const phraseRows = VOICE_COMMAND_PHRASES.map(
    (entry) =>
      `  {"${escapeCppString(entry.phrase)}", "${escapeCppString(entry.command)}", "${escapeCppString(entry.param)}"},`
  ).join('\n');

  const politenessRows = POLITENESS_AFFIXES.map(
    (affix) => `  "${escapeCppString(affix)}",`
  ).join('\n');

  return `// VoiceKit v${VOICEKIT_LIBRARY_VERSION} — Commandes vocales locales securisees (ToolRegistry)
// STT cloud (Gemini/OpenAI) + grammaire fermee de phrases completes sur M5Stack CoreS3
#include <Arduino.h>
#include <M5Unified.h>
#include <ToolRegistry.h>
#include <VoiceKit.h>
#include <algorithm>
#include <string>

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

static VoiceKit voice;
static ToolRegistry registry;
static int s_volume = ${initialVolume};

struct VoiceCommandPhrase {
  const char* phrase;
  const char* command;
  const char* param;
};

struct VoiceCommandMatch {
  bool recognized = false;
  const char* command = "";
  const char* param = "";
};

static constexpr VoiceCommandPhrase kAllowedPhrases[] = {
${phraseRows}
};

static constexpr const char* kPolitenessAffixes[] = {
${politenessRows}
};

static bool isAsciiSeparator(unsigned char c) {
  switch (c) {
    case ' ': case '\\t': case '\\r': case '\\n':
    case '\\'': case '\`': case '"':
    case '.': case ',': case '!': case '?': case ';': case ':':
    case '(': case ')': case '[': case ']': case '-': case '/': case '_':
      return true;
    default:
      return false;
  }
}

static void appendSpace(std::string& out, bool& lastWasSpace) {
  if (!lastWasSpace) {
    out.push_back(' ');
    lastWasSpace = true;
  }
}

static std::string normalizeTranscriptForCommand(const std::string& input) {
  std::string out;
  out.reserve(input.size());
  bool lastWasSpace = true;

  const size_t n = input.size();
  size_t i = 0;
  while (i < n) {
    const unsigned char b0 = static_cast<unsigned char>(input[i]);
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
    if (i + 1 < n) {
      const unsigned char b1 = static_cast<unsigned char>(input[i + 1]);
      if (b0 == 0xC2 && (b1 == 0xA0 || b1 == 0xAB || b1 == 0xBB)) {
        appendSpace(out, lastWasSpace);
        i += 2;
        continue;
      }
      if (b0 == 0xC3) {
        char mapped = 0;
        if ((b1 >= 0x80 && b1 <= 0x85) || (b1 >= 0xA0 && b1 <= 0xA5)) mapped = 'a';
        else if (b1 == 0x87 || b1 == 0xA7) mapped = 'c';
        else if ((b1 >= 0x88 && b1 <= 0x8B) || (b1 >= 0xA8 && b1 <= 0xAB)) mapped = 'e';
        else if ((b1 >= 0x8C && b1 <= 0x8F) || (b1 >= 0xAC && b1 <= 0xAF)) mapped = 'i';
        else if (b1 == 0x91 || b1 == 0xB1) mapped = 'n';
        else if ((b1 >= 0x92 && b1 <= 0x96) || (b1 >= 0xB2 && b1 <= 0xB6)) mapped = 'o';
        else if ((b1 >= 0x99 && b1 <= 0x9C) || (b1 >= 0xB9 && b1 <= 0xBC)) mapped = 'u';
        else if (b1 == 0x9D || b1 == 0xBD || b1 == 0xBF) mapped = 'y';
        if (mapped != 0) {
          out.push_back(mapped);
          lastWasSpace = false;
          i += 2;
          continue;
        }
      }
      if (b0 == 0xC5 && (b1 == 0x92 || b1 == 0x93)) {
        out.append("oe");
        lastWasSpace = false;
        i += 2;
        continue;
      }
    }
    if (i + 2 < n && b0 == 0xE2 && static_cast<unsigned char>(input[i + 1]) == 0x80) {
      const unsigned char b2 = static_cast<unsigned char>(input[i + 2]);
      const bool isTypoSep = (b2 >= 0x80 && b2 <= 0x8B) || (b2 >= 0x90 && b2 <= 0x95) ||
                             (b2 >= 0x98 && b2 <= 0x9F) || (b2 == 0xA6) || (b2 == 0xAF);
      if (isTypoSep) {
        appendSpace(out, lastWasSpace);
        i += 3;
        continue;
      }
    }
    out.push_back(static_cast<char>(b0));
    lastWasSpace = false;
    ++i;
  }

  while (!out.empty() && out.back() == ' ') out.pop_back();
  return out;
}

static std::string stripPolitenessAffixes(const std::string& normalized) {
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

static VoiceCommandMatch matchVoiceCommand(const String& raw) {
  VoiceCommandMatch out;
  const std::string normalized = normalizeTranscriptForCommand(std::string(raw.c_str()));
  if (normalized.empty()) return out;

  const std::string candidate = stripPolitenessAffixes(normalized);
  for (const auto& entry : kAllowedPhrases) {
    if (candidate == entry.phrase) {
      out.recognized = true;
      out.command = entry.command;
      out.param = entry.param;
      return out;
    }
  }
  return out;
}

static ToolResult handleScreenColor(const ToolArgs& args) {
  String color = args.getString("color");
  if (color == "red")        M5.Display.fillScreen(TFT_RED);
  else if (color == "blue")  M5.Display.fillScreen(TFT_BLUE);
  else if (color == "green") M5.Display.fillScreen(TFT_DARKGREEN);
  else return ToolResult::invalidArgument("Couleur non autorisee");
  return ToolResult::success("Ecran " + color + " affiche.");
}

static ToolResult handleDrawShape(const ToolArgs& args) {
  String shape = args.getString("shape");
  M5.Display.fillScreen(TFT_BLACK);
  if (shape == "circle")      M5.Display.fillCircle(160, 120, 60, TFT_GREENYELLOW);
  else if (shape == "square") M5.Display.fillRect(100, 60, 120, 120, TFT_GREENYELLOW);
  else return ToolResult::invalidArgument("Forme non autorisee");
  return ToolResult::success("Forme " + shape + " affichee.");
}

static ToolResult handleClearScreen(const ToolArgs&) {
  M5.Display.fillScreen(TFT_BLACK);
  return ToolResult::success("Ecran efface.");
}

static ToolResult handleAdjustVolume(const ToolArgs& args) {
  String direction = args.getString("direction");
  if (direction == "up")        s_volume = std::min(100, s_volume + 15);
  else if (direction == "down") s_volume = std::max(0, s_volume - 15);
  else return ToolResult::invalidArgument("Direction de volume non autorisee");
  voice.setVolume(static_cast<uint8_t>(s_volume));
  return ToolResult::success("Volume regle a " + String(s_volume) + " %.");
}

static bool dispatchCommand(const String& raw) {
  const VoiceCommandMatch match = matchVoiceCommand(raw);
  if (!match.recognized) {
    Serial.printf("[CMD] Commande rejetee (aucune action) : %s\\n", raw.c_str());
    return false;
  }

  ToolArgs args;
  const String cmd(match.command);
  if (cmd == "set_screen_color") {
    args.set("color", String(match.param));
    registry.execute("set_screen_color", args);
  } else if (cmd == "draw_shape") {
    args.set("shape", String(match.param));
    registry.execute("draw_shape", args);
  } else if (cmd == "clear_screen") {
    registry.execute("clear_screen");
  } else if (cmd == "adjust_volume") {
    args.set("direction", String(match.param));
    registry.execute("adjust_volume", args);
  } else {
    return false;
  }
  return true;
}

void setup() {
  auto cfg = M5.config();
  cfg.internal_mic = true;
  cfg.internal_spk = true;
  M5.begin(cfg);
  Serial.begin(115200);

  registry.registerTool("set_screen_color", "Change la couleur de l'ecran", handleScreenColor,
                        {ToolParam("color", ToolParamType::STRING, true, "red, blue, green")},
                        ToolSecurityPolicy::WRITE);
  registry.registerTool("draw_shape", "Dessine une forme simple", handleDrawShape,
                        {ToolParam("shape", ToolParamType::STRING, true, "circle, square")},
                        ToolSecurityPolicy::WRITE);
  registry.registerTool("clear_screen", "Efface l'ecran", handleClearScreen,
                        {}, ToolSecurityPolicy::WRITE);
  registry.registerTool("adjust_volume", "Ajuste le volume local", handleAdjustVolume,
                        {ToolParam("direction", ToolParamType::STRING, true, "up, down")},
                        ToolSecurityPolicy::WRITE);

  VoiceKitConfig vcfg;
  vcfg.provider = ${providerEnum};
  vcfg.apiKey = ${apiKeyMacro};
  vcfg.language = "${language}";
  vcfg.volume = static_cast<uint8_t>(s_volume);
  vcfg.wifiMode = WiFiMode::MANAGED_WIFI;
  vcfg.wifiSSID = WIFI_SSID;
  vcfg.wifiPassword = WIFI_PASSWORD;
  vcfg.muteSpeakerDuringSTT = true;
  vcfg.systemInstruction = VOICEKIT_DEFAULT_STT_INSTRUCTION;

  voice.onTranscription([](const String& text, bool isFinal) {
    if (isFinal) {
      Serial.printf("[CMD] Entendu: %s\\n", text.c_str());
      dispatchCommand(text);
    }
  });

  voice.begin(vcfg);
}

void loop() {
  M5.update();
  voice.update();
  registry.update();

  auto touch = M5.Touch.getDetail();
  if (touch.wasClicked()) {
    if (voice.isListening()) voice.stopListening();
    else if (voice.isReady()) voice.listen();
  }
  delay(5);
}
`;
}

function generateQuizCpp(params = {}) {
  const providerEnum = resolveProviderEnum(params.provider);
  const apiKeyMacro = resolveApiKeyMacro(params.provider);
  const language = escapeCppString(params.language || 'fr-CH');
  const voiceEnabled = params.voiceEnabled !== false;
  const volume = clampVolume(params.volume ?? 65);

  return `// VoiceKit v${VOICEKIT_LIBRARY_VERSION} — Quiz interactif minimal (tactile + TTS + machine a etats)
// Exemple pedagogique autonome pour M5Stack CoreS3 (320x240)
#include <Arduino.h>
#include <M5Unified.h>
#include <VoiceKit.h>

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

struct QuizQuestion {
  const char* prompt;
  const char* choices[3];
  int correctIndex;
};

static const QuizQuestion kQuestions[] = {
  {"Capitale de la Suisse ?", {"Zurich", "Berne", "Geneve"}, 1},
  {"Microcontroleur du CoreS3 ?", {"ESP32-S3", "ESP8266", "RP2040"}, 0}
};
static constexpr int kQuestionCount = 2;

static VoiceKit voice;
static int s_index = 0;
static int s_score = 0;
static bool s_finished = false;
static constexpr bool kVoiceEnabled = ${voiceEnabled ? 'true' : 'false'};

static void drawQuestion() {
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setTextColor(TFT_WHITE, TFT_BLACK);
  M5.Display.setTextSize(2);
  if (s_finished) {
    M5.Display.drawString("Score final :", 16, 40);
    M5.Display.drawString(String(s_score) + " / " + String(kQuestionCount), 16, 80);
    return;
  }
  const auto& q = kQuestions[s_index];
  M5.Display.drawString(q.prompt, 12, 16);
  for (int i = 0; i < 3; ++i) {
    int y = 64 + i * 54;
    M5.Display.fillRoundRect(16, y, 288, 44, 8, 0x2104);
    M5.Display.drawString(q.choices[i], 28, y + 14);
  }
  if (kVoiceEnabled && voice.isReady()) {
    voice.say(q.prompt);
  }
}

void setup() {
  auto cfg = M5.config();
  cfg.internal_spk = true;
  M5.begin(cfg);
  Serial.begin(115200);

  VoiceKitConfig vcfg;
  vcfg.provider = ${providerEnum};
  vcfg.apiKey = ${apiKeyMacro};
  vcfg.language = "${language}";
  vcfg.volume = ${volume};
  vcfg.wifiMode = WiFiMode::MANAGED_WIFI;
  vcfg.wifiSSID = WIFI_SSID;
  vcfg.wifiPassword = WIFI_PASSWORD;
  vcfg.systemInstruction = VOICEKIT_DEFAULT_TTS_INSTRUCTION;

  voice.onReady([]() { drawQuestion(); });
  voice.begin(vcfg);
  drawQuestion();
}

void loop() {
  M5.update();
  voice.update();

  auto t = M5.Touch.getDetail();
  if (t.wasClicked()) {
    if (s_finished) {
      s_index = 0;
      s_score = 0;
      s_finished = false;
      drawQuestion();
    } else if (t.y >= 64 && t.y < 226) {
      int choice = (t.y - 64) / 54;
      if (choice == kQuestions[s_index].correctIndex) s_score++;
      s_index++;
      if (s_index >= kQuestionCount) s_finished = true;
      drawQuestion();
    }
  }
  delay(5);
}
`;
}

/**
 * Retourne le descriptif complet + code C++ prêt à afficher, copier ou télécharger.
 */
export function buildExampleCodeBundle(appId, params = {}, isEnglish = false) {
  const commonLibs = [
    'm5stack/M5CoreS3@1.0.0',
    'm5stack/M5Unified@0.2.23',
    `calmtechnology-ch/VoiceKit (v${VOICEKIT_LIBRARY_VERSION})`,
  ];

  const commonPrereqs = isEnglish
    ? [
        'M5Stack CoreS3 (ESP32-S3, 16 MB Flash, 8 MB PSRAM)',
        '2.4 GHz Wi-Fi network + Gemini or OpenAI API key in include/secrets.h',
        'PlatformIO with -std=gnu++17 and -DVOXCORE_AUDIO_MODE=2',
      ]
    : [
        'M5Stack CoreS3 (ESP32-S3, 16 Mo Flash, 8 Mo PSRAM)',
        'Réseau Wi-Fi 2,4 GHz + clé API Gemini ou OpenAI dans include/secrets.h',
        'PlatformIO avec -std=gnu++17 et -DVOXCORE_AUDIO_MODE=2',
      ];

  switch (appId) {
    case TTS_EXAMPLE_APP_ID:
      return {
        appId,
        filename: 'voicekit_tts_example.cpp',
        title: isEnglish ? 'Make CoreS3 speak (TTS)' : 'Faire parler le CoreS3 (TTS)',
        description: isEnglish
          ? 'Minimal Text-to-Speech sketch using VoiceKit::say() and touch STOP.'
          : 'Exemple minimal de synthèse vocale utilisant VoiceKit::say() et arrêt tactile STOP.',
        officialPath: 'examples/MinimalTTS/src/main.cpp',
        voiceKitVersion: VOICEKIT_LIBRARY_VERSION,
        adaptedForStudio: true,
        githubUrl: `${VOICEKIT_GITHUB_BASE}/tree/main/examples/MinimalTTS`,
        prerequisites: commonPrereqs,
        libraries: commonLibs,
        functions: isEnglish
          ? [
              { name: 'voice.begin(vcfg)', detail: 'Initializes Wi-Fi, audio output (24 kHz), and the voice service.' },
              { name: 'voice.say(kPhrase)', detail: 'Synthesizes the text and plays it on the CoreS3 speaker.' },
              { name: 'voice.stop()', detail: 'Immediately interrupts ongoing speech playback.' },
              { name: 'voice.update()', detail: 'Non-blocking loop tick that drives audio and callbacks.' },
            ]
          : [
              { name: 'voice.begin(vcfg)', detail: 'Initialise le Wi-Fi, la sortie audio 24 kHz et le service vocal.' },
              { name: 'voice.say(kPhrase)', detail: 'Synthétise le texte et le lit sur le haut-parleur du CoreS3.' },
              { name: 'voice.stop()', detail: 'Interrompt immédiatement la lecture vocale en cours.' },
              { name: 'voice.update()', detail: 'Traitement périodique non bloquant à appeler dans loop().' },
            ],
        code: generateTtsCpp(params),
        secretsHeader: generateSecretsExampleHeader(),
      };

    case STT_EXAMPLE_APP_ID:
      return {
        appId,
        filename: 'voicekit_stt_example.cpp',
        title: isEnglish ? 'Show what I say (STT)' : 'Afficher ce que je dis (STT)',
        description: isEnglish
          ? 'Push-to-Talk speech recognition using the CoreS3 ES7210 microphone.'
          : 'Reconnaissance vocale Push-to-Talk avec le microphone intégré du CoreS3.',
        officialPath: 'examples/MinimalSTT/src/main.cpp',
        voiceKitVersion: VOICEKIT_LIBRARY_VERSION,
        adaptedForStudio: true,
        githubUrl: `${VOICEKIT_GITHUB_BASE}/tree/main/examples/MinimalSTT`,
        prerequisites: commonPrereqs,
        libraries: commonLibs,
        functions: isEnglish
          ? [
              { name: 'voice.listen()', detail: 'Starts 16 kHz PCM capture from the CoreS3 microphone.' },
              { name: 'voice.stopListening()', detail: 'Stops capture and requests the final transcription.' },
              { name: 'voice.onTranscription(cb)', detail: 'Receives interim and final transcribed text.' },
            ]
          : [
              { name: 'voice.listen()', detail: 'Démarre la capture PCM 16 kHz sur le microphone du CoreS3.' },
              { name: 'voice.stopListening()', detail: 'Termine la capture et demande la transcription finale.' },
              { name: 'voice.onTranscription(cb)', detail: 'Reçoit les transcriptions partielles et finales.' },
            ],
        code: generateSttCpp(params),
        secretsHeader: generateSecretsExampleHeader(),
      };

    case PERSONAL_ASSISTANT_APP_ID:
      return {
        appId,
        filename: 'voicekit_assistant_example.cpp',
        title: isEnglish ? 'Personal Assistant (Conversation)' : 'Assistant personnel (Conversation)',
        description: isEnglish
          ? 'Bidirectional real-time voice conversation with Gemini Live or OpenAI Realtime.'
          : 'Conversation vocale bidirectionnelle temps réel avec Gemini Live ou OpenAI Realtime.',
        officialPath: 'examples/MinimalConversation/src/main.cpp',
        voiceKitVersion: VOICEKIT_LIBRARY_VERSION,
        adaptedForStudio: true,
        githubUrl: `${VOICEKIT_GITHUB_BASE}/tree/main/examples/MinimalConversation`,
        prerequisites: commonPrereqs,
        libraries: commonLibs,
        functions: isEnglish
          ? [
              { name: 'vcfg.enableConversation = true', detail: 'Enables full bidirectional AI conversation mode.' },
              { name: 'vcfg.conversationInstruction', detail: 'Sets the assistant personality and reply rules.' },
              { name: 'voice.onAssistantText(cb)', detail: 'Receives the text transcript of assistant replies.' },
            ]
          : [
              { name: 'vcfg.enableConversation = true', detail: 'Active le mode conversationnel bidirectionnel.' },
              { name: 'vcfg.conversationInstruction', detail: 'Définit la personnalité et les consignes de l’assistant.' },
              { name: 'voice.onAssistantText(cb)', detail: 'Reçoit le texte des réponses de l’assistant.' },
            ],
        code: generateAssistantCpp(params),
        secretsHeader: generateSecretsExampleHeader(),
      };

    case VOICE_COMMANDS_APP_ID:
      return {
        appId,
        filename: 'voicekit_commands_example.cpp',
        title: isEnglish ? 'Voice Commands (ToolRegistry)' : 'Commandes vocales (ToolRegistry)',
        description: isEnglish
          ? 'Cloud STT paired with VoiceKit ToolRegistry for safe, closed allow-list local actions.'
          : 'STT cloud couplé à VoiceKit ToolRegistry pour exécuter des actions locales autorisées.',
        officialPath: 'examples/LocalToolRegistryDemo/src/main.cpp',
        voiceKitVersion: VOICEKIT_LIBRARY_VERSION,
        adaptedForStudio: true,
        githubUrl: `${VOICEKIT_GITHUB_BASE}/tree/main/examples/LocalToolRegistryDemo`,
        prerequisites: commonPrereqs,
        libraries: commonLibs,
        functions: isEnglish
          ? [
              { name: 'registry.registerTool(...)', detail: 'Registers a typed local hardware action in a closed allow-list.' },
              { name: 'registry.execute(id, args)', detail: 'Validates parameters and runs the local CoreS3 handler.' },
              { name: 'voice.onTranscription(cb)', detail: 'Routes final recognized speech to the local command matcher.' },
            ]
          : [
              { name: 'registry.registerTool(...)', detail: 'Enregistre une action matérielle locale dans une liste fermée.' },
              { name: 'registry.execute(id, args)', detail: 'Valide les paramètres et exécute l’action locale sur le CoreS3.' },
              { name: 'voice.onTranscription(cb)', detail: 'Transmet la transcription finale au routeur local.' },
            ],
        code: generateVoiceCommandsCpp(params),
        secretsHeader: generateSecretsExampleHeader(),
      };

    case INTERACTIVE_QUIZ_APP_ID:
    default:
      return {
        appId: INTERACTIVE_QUIZ_APP_ID,
        filename: 'voicekit_quiz_example.cpp',
        title: isEnglish ? 'Interactive Quiz (Touch + TTS)' : 'Quiz interactif (Tactile + TTS)',
        description: isEnglish
          ? 'Autonomous state-machine quiz combining 320×240 touch buttons, score tracking, and VoiceKit TTS.'
          : 'Quiz autonome combinant boutons tactiles 320×240, calcul de score et synthèse vocale VoiceKit.',
        officialPath: 'examples/MinimalTTS/src/main.cpp',
        voiceKitVersion: VOICEKIT_LIBRARY_VERSION,
        adaptedForStudio: true,
        githubUrl: VOICEKIT_GITHUB_BASE,
        prerequisites: commonPrereqs,
        libraries: commonLibs,
        functions: isEnglish
          ? [
              { name: 'drawQuestion()', detail: 'Renders the current state (question + 3 touch buttons or final score).' },
              { name: 'M5.Touch.getDetail()', detail: 'Detects player taps to select an answer or restart.' },
              { name: 'voice.say(q.prompt)', detail: 'Reads the current question aloud on the CoreS3 speaker.' },
            ]
          : [
              { name: 'drawQuestion()', detail: 'Affiche l’état courant (question + 3 boutons tactiles ou score final).' },
              { name: 'M5.Touch.getDetail()', detail: 'Détecte les appuis tactiles pour répondre ou recommencer.' },
              { name: 'voice.say(q.prompt)', detail: 'Lit la question à voix haute sur le haut-parleur du CoreS3.' },
            ],
        code: generateQuizCpp(params),
        secretsHeader: generateSecretsExampleHeader(),
      };
  }
}
