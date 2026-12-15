#include <Arduino.h>
#include <M5Unified.h>

// En mode générique (VOICEKIT_GENERIC_FIRMWARE), exclure explicitement secrets.h
// et secrets.example.h même si secrets.h existe sur le poste du développeur.
#ifdef VOICEKIT_GENERIC_FIRMWARE
#define WIFI_SSID ""
#define WIFI_PASSWORD ""
#define GEMINI_API_KEY ""
#define OPENAI_API_KEY ""
#else
#if __has_include("secrets.h")
#include "secrets.h"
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
#endif

#include "AppConfig.h"
#include "ApplicationManager.h"
#include "ConfigManager.h"
#include "CredentialsManager.h"
#include "Diagnostics.h"
#include "DisplayUI.h"
#include "InteractiveDemoController.h"
#include "SerialProtocol.h"
#include "SetupManager.h"
#include "Version.h"
#include "VoiceController.h"

namespace {

vkstudio::ConfigManager g_configManager;
vkstudio::CredentialsManager g_credentialsManager;
vkstudio::SetupManager g_setupManager;
vkstudio::Diagnostics g_diagnostics;
vkstudio::VoiceController g_voiceController;
vkstudio::SerialProtocol g_serialProtocol;
vkstudio::DisplayUI g_displayUi;
vkstudio::ApplicationManager g_appManager;
vkstudio::InteractiveDemoController g_demoController;

uint32_t g_lastDiagPushMs = 0;
bool g_lastSetupOverlayActive = false;

vkstudio::DisplayViewModel buildCurrentViewModel() {
  vkstudio::DisplayViewModel vm =
      g_voiceController.buildDisplayViewModel(g_configManager.getActiveConfig());
  vm.english = g_serialProtocol.useEnglishDisplay();
  vm.setupState = g_setupManager.getUiState();
  vm.setupInfoLine = g_setupManager.getUiInfoLine();
  vm.authReason = g_setupManager.getAuthReason();
  return vm;
}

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
#ifdef VOICEKIT_GENERIC_FIRMWARE
  g_credentialsManager.begin("", "", "", "");
#else
  g_credentialsManager.begin(WIFI_SSID, WIFI_PASSWORD, GEMINI_API_KEY, OPENAI_API_KEY);
#endif

  g_displayUi.begin(
      []() { g_voiceController.onDisplayMainButton(); },
      []() { g_voiceController.triggerStop(); },
      []() { g_setupManager.onTouchAction(); });

  g_serialProtocol.begin(&g_configManager,
                         &g_voiceController,
                         &g_diagnostics,
                         &g_credentialsManager,
                         &g_setupManager,
                         &g_appManager,
                         &g_demoController);

  vkstudio::SetupManagerEvents setupEvents;
  setupEvents.onEmitEvent = [](const char* name, std::function<void(JsonObject)> fillData) {
    g_serialProtocol.emitEvent(name, std::move(fillData));
  };
  setupEvents.onCredentialsChanged = []() {
    g_voiceController.updateCredentials(g_credentialsManager.isWifiConfigured(),
                                        g_credentialsManager.getWifiSsid(),
                                        g_credentialsManager.getGeminiApiKey(),
                                        g_credentialsManager.getOpenAiApiKey());
  };
  setupEvents.onSuspendVoiceSession = []() {
    g_voiceController.suspendSessionForSetup();
  };
  setupEvents.onResumeVoiceSession = []() {
    g_voiceController.resumeSessionAfterSetup();
  };
  g_setupManager.begin(&g_credentialsManager, std::move(setupEvents));

  // Affichage immédiat dès le démarrage (écran d'accueil si non configuré, sinon interface vocale)
  g_displayUi.update(buildCurrentViewModel());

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
  events.onTranscript = [](const String& text, bool isFinal) {
    g_demoController.onTranscriptReceived(text, isFinal);
  };
  events.onSilence = [](const String& reason) {
    g_demoController.onSilenceDetected(reason);
  };
  events.onCaptureProcessing = []() {
    g_demoController.onCaptureProcessingStarted();
  };
  events.shouldSuppressSpeech = []() {
    return g_demoController.shouldSuppressAiSpeech();
  };

  vkstudio::InteractiveDemoCallbacks demoCallbacks;
  demoCallbacks.onEmitEvent = [](const char* name, std::function<void(JsonObject)> fillData) {
    g_serialProtocol.emitEvent(name, std::move(fillData));
  };
  demoCallbacks.isEnglish = []() {
    return g_serialProtocol.useEnglishDisplay();
  };
  g_demoController.begin(&g_voiceController, &g_displayUi, std::move(demoCallbacks));

  g_voiceController.begin(g_configManager.getActiveConfig(),
                          g_credentialsManager.getWifiSsid(),
                          g_credentialsManager.getWifiPassword(),
                          g_credentialsManager.getGeminiApiKey(),
                          g_credentialsManager.getOpenAiApiKey(),
                          std::move(events));

  // Garantit la synchronisation RAM après éventuel fournisseur de remplacement au démarrage
  g_configManager.setActiveConfig(g_voiceController.getActiveConfig());

  // Initialisation du moteur d'applications (restaure l'application enregistrée ou Assistant personnel par défaut)
  vkstudio::ApplicationManagerCallbacks appCallbacks;
  appCallbacks.onEmitEvent = [](const char* name, std::function<void(JsonObject)> fillData) {
    g_serialProtocol.emitEvent(name, std::move(fillData));
  };
  g_appManager.begin(&g_configManager, &g_voiceController, &g_displayUi, std::move(appCallbacks));

  if (g_setupManager.getUiState() != vkstudio::SetupUiState::NONE || !g_appManager.activeAppOwnsDisplay()) {
    g_displayUi.update(buildCurrentViewModel());
  }
}

void loop() {
  const uint32_t loopStartUs = micros();
  M5.update();

  // 1. Gestion Wi-Fi non bloquante, scan, tests et autorisation physique USB
  g_setupManager.update();

  // 2. Priorité absolue : moteur VoiceKit et interaction vocale
  g_voiceController.update(g_diagnostics);

  // 3. Protocole USB NDJSON non bloquant (toujours actif même sans Wi-Fi ni clés)
  g_serialProtocol.poll();
  g_demoController.update();

  // 4. Interface tactile autonome 320x240 :
  //    - Si Setup / autorisation USB est actif, DisplayUI garde la priorité absolue.
  //    - Sinon, si une démo interactive (STT / Commandes vocales) possède l'écran, elle gère son rendu.
  //    - Sinon, si l'application active possède l'écran (ex. Quiz), elle gère son propre rendu/tactile.
  //    - Sinon (Assistant personnel), DisplayUI fonctionne à l'identique de la v0.4.1.
  const bool setupOverlayActive = (g_setupManager.getUiState() != vkstudio::SetupUiState::NONE);
  if (g_lastSetupOverlayActive && !setupOverlayActive) {
    g_displayUi.invalidate();
    g_appManager.onDisplayOverlayDismissed();
    g_demoController.onDisplayOverlayDismissed();
  }
  g_lastSetupOverlayActive = setupOverlayActive;

  if (setupOverlayActive) {
    g_displayUi.pollTouch();
    g_displayUi.update(buildCurrentViewModel());
  } else if (g_demoController.isDisplayActive()) {
    g_appManager.update();
  } else if (g_appManager.activeAppOwnsDisplay()) {
    g_appManager.update();
  } else {
    g_appManager.update();
    g_displayUi.pollTouch();
    g_displayUi.update(buildCurrentViewModel());
  }

  // 5. Diagnostics périodiques à fréquence limitée, suspendus pendant l'audio actif
  uint32_t now = millis();
  if (!g_voiceController.isBusy() &&
      (now - g_lastDiagPushMs) >= vkstudio::kDiagnosticsPushIntervalMs) {
    g_lastDiagPushMs = now;
    g_serialProtocol.emitEvent("diagnostics", [](JsonObject d) {
      g_diagnostics.writeToJson(d, g_voiceController.buildRuntimeSnapshot());
      g_appManager.writeDiagnosticsJson(d);
    });
  }

  g_diagnostics.recordMainLoopDurationUs(micros() - loopStartUs);
  delay(2);
}
