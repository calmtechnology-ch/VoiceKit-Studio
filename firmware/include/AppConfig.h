#pragma once

#include <Arduino.h>
#include <stdint.h>

namespace vkstudio {

// Limites documentées et validées pour ESP32-S3 / NVS / NDJSON
constexpr size_t kMaxSerialLineLength = 4096;
constexpr size_t kMaxSystemPromptLength = 1500;
constexpr size_t kMaxShortFieldLength = 64;
constexpr size_t kMaxRoleLength = 128;
constexpr size_t kMaxAccentLength = 64;
constexpr size_t kMaxNvsConfigBytes = 3500;
constexpr size_t kMaxApplicationJsonBytes = 32768;
constexpr size_t kMaxQuizQuestions = 50;
constexpr uint32_t kAppTransferTimeoutMs = 10000;

constexpr uint32_t kReconnectTimeoutMs = 15000;
constexpr uint32_t kDiagnosticsPushIntervalMs = 2500;
constexpr uint32_t kWifiReconnectIntervalMs = 8000;

// Constantes par défaut (alignées sur VoiceKit v0.6.7.2)
constexpr uint8_t kDefaultVolume = 65;
constexpr uint32_t kDefaultSpeechThresholdRms = 380;
constexpr uint32_t kDefaultMinSpeechMs = 250;
constexpr uint32_t kDefaultMinCaptureMs = 350;
constexpr uint32_t kDefaultMinConsecutiveSpeechMs = 120;
constexpr uint32_t kDefaultMaxRecordMs = 15000;
constexpr uint32_t kDefaultSilenceTimeoutMs = 1200;

struct AudioMicConfig {
  uint32_t speechThresholdFloorRms = kDefaultSpeechThresholdRms;  // 100..2500 RMS
  uint32_t minSpeechDurationMs = kDefaultMinSpeechMs;             // 100..2000 ms
  uint32_t minCaptureDurationMs = kDefaultMinCaptureMs;           // 150..2000 ms
  uint32_t minConsecutiveSpeechMs = kDefaultMinConsecutiveSpeechMs; // 60..1000 ms
  uint32_t maxRecordDurationMs = kDefaultMaxRecordMs;             // 3000..30000 ms
  uint32_t silenceValidationMs = kDefaultSilenceTimeoutMs;        // 400..4000 ms
};

struct StudioConfig {
  uint8_t schemaVersion = 1;
  String profileName = "Oscar";
  String assistantName = "Oscar";
  String role = "Assistant personnel francophone";
  String provider = "gemini";      // "gemini" | "openai"
  String language = "fr-CH";       // fr-FR, fr-CH, en-US, en-GB, de-DE, it-IT, es-ES
  String voice = "Kore";           // Voix compatible fournisseur actif
  String style = "natural";        // natural | professional | expressive | narrative
  String tone = "warm";            // neutral | calm | warm | cheerful | serious
  String accent = "";              // Accent optionnel (directive textuelle)
  String responseLength = "short"; // short | medium | detailed
  uint8_t volume = kDefaultVolume; // 0..100 %
  bool muted = false;
  String interaction = "ptt";      // "ptt" (v0.1.0)
  String systemPrompt =
      "Tu t'appelles Oscar. Tu es un assistant personnel francophone. "
      "Tu reponds avec bienveillance et simplicite. "
      "Tu utilises des phrases courtes. "
      "Tu limites tes reponses a trois phrases. "
      "Tu demandes une precision si la question est ambigue.";
  AudioMicConfig mic;
};

}  // namespace vkstudio
