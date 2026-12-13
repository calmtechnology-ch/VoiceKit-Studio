#include <Arduino.h>
#include <M5Unified.h>

// Inclure secrets.h et résoudre les alias GEMINI_KEY / OPENAI_KEY AVANT
// VoiceController.h (qui inclut VoiceKit/VoiceHubConfig.h, lequel définit
// GEMINI_API_KEY à "" si non encore défini).
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

#ifndef WIFI_SSID
#define WIFI_SSID ""
#endif

#ifndef WIFI_PASSWORD
#define WIFI_PASSWORD ""
#endif

#ifndef GEMINI_API_KEY
#ifdef GEMINI_KEY
#define GEMINI_API_KEY GEMINI_KEY
#else
#define GEMINI_API_KEY ""
#endif
#endif

#ifndef OPENAI_API_KEY
#ifdef OPENAI_KEY
#define OPENAI_API_KEY OPENAI_KEY
#else
#define OPENAI_API_KEY ""
#endif
#endif

#include "AppConfig.h"
#include "ConfigManager.h"
#include "Diagnostics.h"
#include "DisplayUI.h"
#include "SerialProtocol.h"
#include "Version.h"
#include "VoiceController.h"

namespace {

vkstudio::ConfigManager g_configManager;
vkstudio::Diagnostics g_diagnostics;
vkstudio::VoiceController g_voiceController;
vkstudio::SerialProtocol g_serialProtocol;
vkstudio::DisplayUI g_displayUi;

uint32_t g_lastDiagPushMs = 0;

}  // namespace

void setup() {
  // Tampon RX dimensionné pour absorber les trames NDJSON longues (apply_config / save_config)
  // sans débordement du buffer USB CDC par défaut (256 octets sur ESP32-S3).
  Serial.setRxBufferSize(vkstudio::kMaxSerialLineLength);
  Serial.begin(115200);
  // Ne jamais bloquer en attendant le port USB : le CoreS3 doit démarrer sur batterie

  auto m5cfg = M5.config();
  m5cfg.internal_spk = true;
  m5cfg.internal_mic = true;
  M5.begin(m5cfg);

  g_diagnostics.begin();
  g_configManager.begin();

  g_displayUi.begin(
      []() { g_voiceController.onDisplayMainButton(); },
      []() { g_voiceController.triggerStop(); });

  // Affichage immédiat dès le démarrage
  g_displayUi.update(g_voiceController.buildDisplayViewModel(g_configManager.getActiveConfig()));

  g_serialProtocol.begin(&g_configManager, &g_voiceController, &g_diagnostics);

  vkstudio::VoiceControllerEvents events;
  events.onEmitEvent = [](const char* name, std::function<void(JsonObject)> fillData) {
    g_serialProtocol.emitEvent(name, std::move(fillData));
  };
  events.onErrorRecorded = [](const String& msg) {
    g_diagnostics.recordError(msg);
  };
  events.onLatencyRecorded = [](int32_t latencyMs) {
    g_diagnostics.recordLatencyMs(latencyMs);
  };
  events.onConfigSynced = [](const vkstudio::StudioConfig& syncedCfg) {
    // Synchronisation RAM uniquement (aucune écriture NVS automatique)
    g_configManager.setActiveConfig(syncedCfg);
  };

  g_voiceController.begin(g_configManager.getActiveConfig(),
                          WIFI_SSID,
                          WIFI_PASSWORD,
                          GEMINI_API_KEY,
                          OPENAI_API_KEY,
                          std::move(events));

  // Garantit la synchronisation RAM après éventuel fournisseur de remplacement au démarrage
  g_configManager.setActiveConfig(g_voiceController.getActiveConfig());
  g_displayUi.update(g_voiceController.buildDisplayViewModel(g_configManager.getActiveConfig()));
}

void loop() {
  M5.update();

  // 1. Priorité absolue : moteur VoiceKit et interaction vocale
  g_voiceController.update(g_diagnostics);

  // 2. Protocole USB NDJSON non bloquant (sans dépendre d'une connexion USB active)
  g_serialProtocol.poll();

  // 3. Interface tactile autonome 320x240
  g_displayUi.pollTouch();
  g_displayUi.update(g_voiceController.buildDisplayViewModel(g_configManager.getActiveConfig()));

  // 4. Diagnostics périodiques à fréquence limitée, suspendus pendant l'audio actif
  uint32_t now = millis();
  if (!g_voiceController.isBusy() &&
      (now - g_lastDiagPushMs) >= vkstudio::kDiagnosticsPushIntervalMs) {
    g_lastDiagPushMs = now;
    g_serialProtocol.emitEvent("diagnostics", [](JsonObject d) {
      g_diagnostics.writeToJson(d, g_voiceController.buildRuntimeSnapshot());
    });
  }

  delay(2);
}
