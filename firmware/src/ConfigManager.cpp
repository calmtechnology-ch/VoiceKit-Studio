#include "ConfigManager.h"
#include <Preferences.h>
#include "ProfileManager.h"

namespace vkstudio {

void ConfigManager::begin() {
  activeConfig_ = ProfileManager::makeDefaultConfig();
  savedConfig_ = activeConfig_;
  hasSaved_ = false;

  StudioConfig loaded;
  if (loadFromNvs(loaded)) {
    activeConfig_ = loaded;
    savedConfig_ = loaded;
    hasSaved_ = true;
  }
}

bool ConfigManager::isModifiedSinceSave() const {
  if (!hasSaved_) return true;
  return !ProfileManager::equals(activeConfig_, savedConfig_);
}

void ConfigManager::setActiveConfig(const StudioConfig& cfg) {
  StudioConfig normalized = cfg;
  String errCode, errMsg;
  if (ProfileManager::normalizeConfig(normalized, errCode, errMsg)) {
    activeConfig_ = normalized;
  } else {
    // Normalise au minimum le fournisseur si reconnu afin de ne jamais stocker de casse divergente
    String canonicalProv;
    if (ProfileManager::normalizeProvider(normalized.provider, canonicalProv)) {
      normalized.provider = canonicalProv;
    }
    activeConfig_ = normalized;
  }
}

bool ConfigManager::loadFromNvs(StudioConfig& outConfig) {
  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, true)) {
    return false;
  }
  String json = prefs.getString(kNvsKeyConfig, "");
  prefs.end();

  if (json.isEmpty()) {
    return false;
  }

  String errCode, errMsg;
  if (!ProfileManager::deserializeFromString(json, outConfig, errCode, errMsg)) {
    return false;
  }
  return true;
}

bool ConfigManager::saveActiveConfig(size_t& outBytes,
                                     String& outErrorCode,
                                     String& outErrorMessage) {
  outBytes = 0;

  if (!ProfileManager::validate(activeConfig_, outErrorCode, outErrorMessage)) {
    return false;
  }

  String json = ProfileManager::serializeToString(activeConfig_);
  if (json.isEmpty() || json.length() > kMaxNvsConfigBytes) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Configuration trop volumineuse pour la memoire NVS.";
    return false;
  }

  // Protection contre les écritures flash inutiles si identique
  if (hasSaved_ && ProfileManager::equals(activeConfig_, savedConfig_)) {
    outBytes = json.length();
    outErrorCode = "";
    outErrorMessage = "";
    return true;
  }

  // Protection contre les écritures excessives rapprochées
  uint32_t now = millis();
  if (lastSaveMs_ != 0 && (now - lastSaveMs_) < kMinSaveIntervalMs) {
    outErrorCode = "SAVE_RATE_LIMITED";
    outErrorMessage = "Enregistrements trop rapproches, reessayez dans un instant.";
    return false;
  }

  // Double validation par désérialisation avant écriture flash
  StudioConfig verify;
  if (!ProfileManager::deserializeFromString(json, verify, outErrorCode, outErrorMessage)) {
    return false;
  }

  Preferences prefs;
  if (!prefs.begin(kNvsNamespace, false)) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'ouvrir l'espace NVS.";
    return false;
  }

  size_t written = prefs.putString(kNvsKeyConfig, json);
  String readBack = prefs.getString(kNvsKeyConfig, "");
  prefs.end();

  if (written != json.length() || readBack != json) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Echec de verification apres ecriture NVS.";
    return false;
  }

  savedConfig_ = activeConfig_;
  hasSaved_ = true;
  lastSaveMs_ = now;
  outBytes = written;
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ConfigManager::restoreSavedConfig(String& outErrorCode, String& outErrorMessage) {
  StudioConfig loaded;
  if (!loadFromNvs(loaded)) {
    outErrorCode = "NO_SAVED_CONFIG";
    outErrorMessage = "Aucune configuration valide enregistree sur le CoreS3.";
    return false;
  }
  savedConfig_ = loaded;
  activeConfig_ = loaded;
  hasSaved_ = true;
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ConfigManager::resetDefaults(bool persist, String& outErrorCode, String& outErrorMessage) {
  activeConfig_ = ProfileManager::makeDefaultConfig();
  if (persist) {
    size_t bytes = 0;
    return saveActiveConfig(bytes, outErrorCode, outErrorMessage);
  }
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

}  // namespace vkstudio
