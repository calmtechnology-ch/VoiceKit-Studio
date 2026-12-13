#include "CredentialsManager.h"
#include <Preferences.h>
#include "ProfileManager.h"
#include "Version.h"

namespace vkstudio {

namespace {

constexpr const char* kKeyFormatVersion = "fmt_ver";
constexpr const char* kKeySetupDone = "setup_ok";
constexpr const char* kKeyWifiSsid = "wifi_ssid";
constexpr const char* kKeyWifiPass = "wifi_pass";
constexpr const char* kKeyGemini = "key_gemini";
constexpr const char* kKeyOpenAi = "key_openai";

}  // namespace

bool CredentialsManager::hasControlChars(const String& s) {
  for (size_t i = 0; i < s.length(); ++i) {
    unsigned char c = static_cast<unsigned char>(s[i]);
    if (c < 0x20 || c == 0x7F) {
      return true;
    }
  }
  return false;
}

bool CredentialsManager::isRealSecretValue(const String& value) {
  String s = value;
  s.trim();
  if (s.isEmpty()) return false;
  if (s.startsWith("VOTRE_") || s.startsWith("YOUR_")) return false;
  return true;
}

void CredentialsManager::begin(const String& compileWifiSsid,
                               const String& compileWifiPassword,
                               const String& compileGeminiKey,
                               const String& compileOpenAiKey) {
  storageVersion_ = kCredentialsFormatVersion;
  setupCompleted_ = false;
  wifiSsid_ = "";
  wifiPassword_ = "";
  geminiApiKey_ = "";
  openAiApiKey_ = "";

  loadFromNvs();

#ifndef VOICEKIT_GENERIC_FIRMWARE
  // Mode développeur personnel : repli en RAM uniquement si NVS vide
  if (wifiSsid_.isEmpty() && isRealSecretValue(compileWifiSsid)) {
    wifiSsid_ = compileWifiSsid;
    if (isRealSecretValue(compileWifiPassword)) {
      wifiPassword_ = compileWifiPassword;
    }
  }
  if (geminiApiKey_.isEmpty() && isRealSecretValue(compileGeminiKey)) {
    geminiApiKey_ = compileGeminiKey;
  }
  if (openAiApiKey_.isEmpty() && isRealSecretValue(compileOpenAiKey)) {
    openAiApiKey_ = compileOpenAiKey;
  }
#else
  (void)compileWifiSsid;
  (void)compileWifiPassword;
  (void)compileGeminiKey;
  (void)compileOpenAiKey;
#endif

  if (isMinimallyConfigured() && !setupCompleted_) {
    setupCompleted_ = true;
  }
}

bool CredentialsManager::loadFromNvs() {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, true)) {
    return false;
  }

  storageVersion_ = prefs.getUChar(kKeyFormatVersion, kCredentialsFormatVersion);
  setupCompleted_ = prefs.getBool(kKeySetupDone, false);

  String ssid = prefs.getString(kKeyWifiSsid, "");
  String pass = prefs.getString(kKeyWifiPass, "");
  String gem = prefs.getString(kKeyGemini, "");
  String oai = prefs.getString(kKeyOpenAi, "");
  prefs.end();

  if (isRealSecretValue(ssid)) wifiSsid_ = ssid;
  if (pass.length() <= kMaxPasswordLength) wifiPassword_ = pass;
  if (isRealSecretValue(gem)) geminiApiKey_ = gem;
  if (isRealSecretValue(oai)) openAiApiKey_ = oai;
  return true;
}

bool CredentialsManager::writeKeyVerified(const char* key, const String& value) {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    return false;
  }
  prefs.putUChar(kKeyFormatVersion, kCredentialsFormatVersion);
  size_t written = prefs.putString(key, value);
  String readBack = prefs.getString(key, "");
  prefs.end();
  return written == value.length() && readBack == value;
}

bool CredentialsManager::hasKeyForProvider(const String& provider) const {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    return false;
  }
  return (canonical == "openai") ? hasOpenAiKey() : hasGeminiKey();
}

String CredentialsManager::getKeyForProvider(const String& provider) const {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    return "";
  }
  return (canonical == "openai") ? openAiApiKey_ : geminiApiKey_;
}

bool CredentialsManager::validateWifiCredentials(const String& ssid,
                                                 const String& password,
                                                 String& outErrorCode,
                                                 String& outErrorMessage) {
  if (ssid.isEmpty() || ssid.length() > kMaxSsidLength) {
    outErrorCode = "INVALID_SSID";
    outErrorMessage = "Nom de reseau Wi-Fi invalide (1 a 32 caracteres).";
    return false;
  }
  if (hasControlChars(ssid)) {
    outErrorCode = "INVALID_SSID";
    outErrorMessage = "Le nom de reseau Wi-Fi contient des caracteres non autorises.";
    return false;
  }
  if (password.length() > kMaxPasswordLength || hasControlChars(password)) {
    outErrorCode = "INVALID_WIFI_PASSWORD";
    outErrorMessage = "Mot de passe Wi-Fi invalide (maximum 64 caracteres).";
    return false;
  }
  return true;
}

bool CredentialsManager::validateApiKey(const String& provider,
                                        const String& apiKey,
                                        String& outErrorCode,
                                        String& outErrorMessage) {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Service IA non reconnu (gemini ou openai attendu).";
    return false;
  }
  String trimmed = apiKey;
  trimmed.trim();
  if (trimmed.length() < kMinApiKeyLength || trimmed.length() > kMaxApiKeyLength) {
    outErrorCode = "INVALID_API_KEY";
    outErrorMessage = "Format de cle API invalide.";
    return false;
  }
  if (hasControlChars(trimmed) || trimmed.indexOf(' ') >= 0) {
    outErrorCode = "INVALID_API_KEY";
    outErrorMessage = "La cle API contient des espaces ou caracteres non valides.";
    return false;
  }
  if (!isRealSecretValue(trimmed)) {
    outErrorCode = "INVALID_API_KEY";
    outErrorMessage = "Cle API factice refusee.";
    return false;
  }
  return true;
}

bool CredentialsManager::saveWifiCredentials(const String& ssid,
                                             const String& password,
                                             bool keepExistingPasswordIfEmpty,
                                             String& outErrorCode,
                                             String& outErrorMessage) {
  String effectivePass = password;
  if (effectivePass.isEmpty() && keepExistingPasswordIfEmpty && ssid == wifiSsid_) {
    effectivePass = wifiPassword_;
  }

  if (!validateWifiCredentials(ssid, effectivePass, outErrorCode, outErrorMessage)) {
    return false;
  }

  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'ouvrir le stockage des identifiants.";
    return false;
  }

  prefs.putUChar(kKeyFormatVersion, kCredentialsFormatVersion);
  size_t wSsid = prefs.putString(kKeyWifiSsid, ssid);
  size_t wPass = prefs.putString(kKeyWifiPass, effectivePass);
  String rSsid = prefs.getString(kKeyWifiSsid, "");
  String rPass = prefs.getString(kKeyWifiPass, "");
  prefs.end();

  if (wSsid != ssid.length() || rSsid != ssid || wPass != effectivePass.length() || rPass != effectivePass) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Verification echouee apres enregistrement du Wi-Fi.";
    return false;
  }

  wifiSsid_ = ssid;
  wifiPassword_ = effectivePass;
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool CredentialsManager::saveProviderKey(const String& provider,
                                         const String& apiKey,
                                         String& outErrorCode,
                                         String& outErrorMessage) {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Service IA non reconnu (gemini ou openai attendu).";
    return false;
  }

  String trimmed = apiKey;
  trimmed.trim();
  if (trimmed.isEmpty()) {
    outErrorCode = "EMPTY_API_KEY";
    outErrorMessage = "Une cle vide ne peut pas remplacer une cle existante.";
    return false;
  }

  if (!validateApiKey(canonical, trimmed, outErrorCode, outErrorMessage)) {
    return false;
  }

  const char* nvsKey = (canonical == "openai") ? kKeyOpenAi : kKeyGemini;
  if (!writeKeyVerified(nvsKey, trimmed)) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'enregistrer la cle API dans la memoire du CoreS3.";
    return false;
  }

  if (canonical == "openai") {
    openAiApiKey_ = trimmed;
  } else {
    geminiApiKey_ = trimmed;
  }

  if (isMinimallyConfigured()) {
    setSetupCompleted(true);
  }

  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool CredentialsManager::clearProviderKey(const String& provider,
                                          String& outErrorCode,
                                          String& outErrorMessage) {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Service IA non reconnu (gemini ou openai attendu).";
    return false;
  }

  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'ouvrir le stockage des identifiants.";
    return false;
  }
  const char* nvsKey = (canonical == "openai") ? kKeyOpenAi : kKeyGemini;
  prefs.remove(nvsKey);
  prefs.end();

  if (canonical == "openai") {
    openAiApiKey_ = "";
  } else {
    geminiApiKey_ = "";
  }

  if (!isMinimallyConfigured()) {
    setSetupCompleted(false);
  }

  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool CredentialsManager::clearAllCredentials(String& outErrorCode, String& outErrorMessage) {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'ouvrir le stockage des identifiants.";
    return false;
  }
  bool ok = prefs.clear();
  prefs.end();

  if (!ok) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Echec lors de la suppression des identifiants.";
    return false;
  }

  wifiSsid_ = "";
  wifiPassword_ = "";
  geminiApiKey_ = "";
  openAiApiKey_ = "";
  setupCompleted_ = false;
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool CredentialsManager::setSetupCompleted(bool completed) {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    return false;
  }
  prefs.putUChar(kKeyFormatVersion, kCredentialsFormatVersion);
  prefs.putBool(kKeySetupDone, completed);
  prefs.end();
  setupCompleted_ = completed;
  return true;
}

}  // namespace vkstudio
