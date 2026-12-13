#pragma once

#include <Arduino.h>
#include <stdint.h>

namespace vkstudio {

/**
 * Gestionnaire persistant dédié aux identifiants (Wi-Fi et clés API).
 * - Stockage dans un espace NVS strictement distinct de StudioConfig ("vkcreds").
 * - Ne journalise ni n'expose jamais les mots de passe ou clés API.
 * - Un champ vide ne supprime jamais implicitement un identifiant enregistré.
 * - En mode générique (VOICEKIT_GENERIC_FIRMWARE), aucun secret compilé n'est utilisé.
 */
class CredentialsManager {
 public:
  static constexpr const char* kNvsNamespace = "vkcreds";
  static constexpr size_t kMaxSsidLength = 32;
  static constexpr size_t kMaxPasswordLength = 64;
  static constexpr size_t kMaxApiKeyLength = 256;
  static constexpr size_t kMinApiKeyLength = 8;

  void begin(const String& compileWifiSsid = "",
             const String& compileWifiPassword = "",
             const String& compileGeminiKey = "",
             const String& compileOpenAiKey = "");

  bool isWifiConfigured() const { return !wifiSsid_.isEmpty(); }
  bool hasWifiPassword() const { return !wifiPassword_.isEmpty(); }
  bool hasGeminiKey() const { return !geminiApiKey_.isEmpty(); }
  bool hasOpenAiKey() const { return !openAiApiKey_.isEmpty(); }
  bool hasAnyProviderKey() const { return hasGeminiKey() || hasOpenAiKey(); }
  bool hasKeyForProvider(const String& provider) const;
  bool isMinimallyConfigured() const { return isWifiConfigured() && hasAnyProviderKey(); }
  bool isSetupCompleted() const { return setupCompleted_; }
  uint8_t getStorageVersion() const { return storageVersion_; }

  // Accès interne réservé au firmware (jamais sérialisé vers le protocole USB)
  const String& getWifiSsid() const { return wifiSsid_; }
  const String& getWifiPassword() const { return wifiPassword_; }
  const String& getGeminiApiKey() const { return geminiApiKey_; }
  const String& getOpenAiApiKey() const { return openAiApiKey_; }
  String getKeyForProvider(const String& provider) const;

  // Validation stricte avant persistance
  static bool validateWifiCredentials(const String& ssid,
                                      const String& password,
                                      String& outErrorCode,
                                      String& outErrorMessage);
  static bool validateApiKey(const String& provider,
                             const String& apiKey,
                             String& outErrorCode,
                             String& outErrorMessage);
  static bool isRealSecretValue(const String& value);

  // Modifications explicites avec vérification après écriture NVS
  bool saveWifiCredentials(const String& ssid,
                           const String& password,
                           bool keepExistingPasswordIfEmpty,
                           String& outErrorCode,
                           String& outErrorMessage);

  bool saveProviderKey(const String& provider,
                       const String& apiKey,
                       String& outErrorCode,
                       String& outErrorMessage);

  bool clearProviderKey(const String& provider,
                        String& outErrorCode,
                        String& outErrorMessage);

  bool clearAllCredentials(String& outErrorCode, String& outErrorMessage);

  bool setSetupCompleted(bool completed);

 private:
  static bool hasControlChars(const String& s);
  bool loadFromNvs();
  bool writeKeyVerified(const char* key, const String& value);

  uint8_t storageVersion_ = 1;
  bool setupCompleted_ = false;
  String wifiSsid_;
  String wifiPassword_;
  String geminiApiKey_;
  String openAiApiKey_;
};

}  // namespace vkstudio
