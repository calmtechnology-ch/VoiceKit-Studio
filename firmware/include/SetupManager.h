#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <functional>
#include <stdint.h>
#include "CredentialsManager.h"

namespace vkstudio {

enum class SetupUiState : uint8_t {
  NONE = 0,          // Configuré et prêt pour l'interface vocale autonome
  SETUP_REQUIRED,    // Aucun identifiant utilisable enregistré
  WAITING_PC,        // En attente de VoiceKit Studio via USB
  AUTHORIZING,       // Demande de confirmation physique sur l'écran du CoreS3
  RECEIVING,         // Réception des paramètres USB
  WIFI_CONNECTING,   // Connexion / test Wi-Fi en cours
  AI_CHECKING,       // Vérification réelle du service IA en cours
  DONE,              // Configuration terminée (transition vers Prêt)
  ERROR              // Erreur de configuration
};

struct SetupManagerEvents {
  std::function<void(const char* eventName, std::function<void(JsonObject)> fillData)> onEmitEvent;
  std::function<void()> onCredentialsChanged;
  std::function<void()> onSuspendVoiceSession;
  std::function<void()> onResumeVoiceSession;
};

class SetupManager {
 public:
  void begin(CredentialsManager* creds, SetupManagerEvents events);
  void update();

  // Autorisation physique temporaire sur l'écran tactile du CoreS3
  bool isUsbConfigAuthorized() const;
  uint32_t getAuthRemainingMs() const;
  void requestPhysicalAuthorization(const String& reason = "");
  void grantPhysicalAuthorization(uint32_t durationMs = 120000);
  void revokePhysicalAuthorization();
  void onTouchAction();

  // État global de configuration
  bool isSetupRequired() const;
  SetupUiState getUiState() const;
  const char* getUiStateCode() const;
  String getUiInfoLine() const { return uiInfoLine_; }
  String getAuthReason() const { return authReason_; }

  // Opérations réseau / provisioning (asynchrones non bloquantes)
  bool startWifiScan(String& outErrorCode, String& outErrorMessage);
  bool startWifiTest(const String& ssid,
                     const String& password,
                     bool saveOnSuccess,
                     bool keepExistingPasswordIfEmpty,
                     String& outErrorCode,
                     String& outErrorMessage);
  bool startProviderTest(const String& provider,
                         const String& apiKey,
                         bool saveOnSuccess,
                         String& outErrorCode,
                         String& outErrorMessage);

  // Déclenchement d'une reconnexion Wi-Fi contrôlée après changement / effacement
  void applyCurrentWifiCredentials();
  void disconnectWifi();

  // Redémarrage différé (laisse le temps à la réponse USB de partir)
  void scheduleRestart(uint32_t delayMs = 350);

  // Sérialisation sécurisée (jamais aucun secret)
  void writeSetupStatusJson(JsonObject obj) const;

 private:
  struct ProviderTestJob {
    SetupManager* self = nullptr;
    String provider;
    String apiKey;
    bool saveOnSuccess = false;
  };

  struct ProviderTestResult {
    bool completed = false;
    bool ok = false;
    bool saved = false;
    String provider;
    String statusCode;  // OK | AUTH_REJECTED | QUOTA_EXCEEDED | NETWORK_ERROR
    String message;
    int httpStatus = 0;
    String apiKeyToSave;
  };

  void startAutoWifiConnect();
  void pollWifiAutoReconnect();
  void pollWifiScan();
  void pollWifiTest();
  void pollProviderTest();
  void startNtpIfNeeded();
  bool checkInternetReachable();

  static void providerTestTask(void* param);
  static int performProviderHttpsCheck(const String& provider, const String& apiKey, String& outStatusCode, String& outMessage);

  void emitEvent(const char* name, std::function<void(JsonObject)> fillData);

  CredentialsManager* creds_ = nullptr;
  SetupManagerEvents events_;

  bool authPending_ = false;
  String authReason_ = "";
  uint32_t authExpiresMs_ = 0;

  bool wifiScanInProgress_ = false;
  uint32_t wifiScanStartedMs_ = 0;

  bool wifiTestInProgress_ = false;
  bool wifiTestSaveOnSuccess_ = false;
  uint32_t wifiTestStartedMs_ = 0;
  String wifiTestSsid_;
  String wifiTestPassword_;
  String prevWifiSsid_;
  String prevWifiPassword_;
  bool prevWifiWasConfigured_ = false;

  volatile bool providerTestRunning_ = false;
  bool providerTestPendingResult_ = false;
  ProviderTestResult providerTestResult_;

  bool ntpConfigured_ = false;
  uint32_t lastWifiReconnectAttemptMs_ = 0;
  bool wifiAutoConnecting_ = false;
  uint32_t wifiConnectStartedMs_ = 0;

  bool restartScheduled_ = false;
  uint32_t restartAtMs_ = 0;

  SetupUiState transientState_ = SetupUiState::NONE;
  uint32_t transientUntilMs_ = 0;
  String uiInfoLine_ = "";
};

}  // namespace vkstudio
