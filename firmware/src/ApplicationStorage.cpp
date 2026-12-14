#include "ApplicationStorage.h"
#include <ArduinoJson.h>
#include <LittleFS.h>
#include "AppConfig.h"
#include "ApplicationTypes.h"

namespace vkstudio {

bool ApplicationStorage::begin() {
  mounted_ = LittleFS.begin(true);
  if (mounted_ && !LittleFS.exists(kDirPath)) {
    LittleFS.mkdir(kDirPath);
  }
  return mounted_;
}

bool ApplicationStorage::hasSavedApplication() const {
  if (!mounted_) return false;
  return LittleFS.exists(kMetaFilePath) && LittleFS.exists(kAppFilePath);
}

bool ApplicationStorage::saveApplication(const String& appId,
                                         const String& rawJson,
                                         String& outErrorCode,
                                         String& outErrorMessage) {
  if (!mounted_) {
    outErrorCode = "STORAGE_UNAVAILABLE";
    outErrorMessage = "Stockage LittleFS indisponible.";
    return false;
  }
  if (rawJson.isEmpty() || rawJson.length() > kMaxApplicationJsonBytes) {
    outErrorCode = "APPLICATION_TOO_LARGE";
    outErrorMessage = "Application trop volumineuse pour le stockage embarque.";
    return false;
  }

  if (!LittleFS.exists(kDirPath)) {
    LittleFS.mkdir(kDirPath);
  }

  const uint32_t expectedCrc =
      computeCrc32(reinterpret_cast<const uint8_t*>(rawJson.c_str()), rawJson.length());
  const String crcHex = crc32ToHex(expectedCrc);

  // Écriture du fichier applicatif
  File appFile = LittleFS.open(kAppFilePath, FILE_WRITE);
  if (!appFile) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'ouvrir le fichier d'application en ecriture.";
    return false;
  }
  size_t written = appFile.write(reinterpret_cast<const uint8_t*>(rawJson.c_str()), rawJson.length());
  appFile.close();

  if (written != rawJson.length()) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Ecriture incomplete du fichier d'application.";
    return false;
  }

  // Écriture des métadonnées + CRC32
  JsonDocument meta;
  meta["schemaVersion"] = 1;
  meta["activeId"] = appId;
  meta["bytes"] = rawJson.length();
  meta["crc32"] = crcHex;

  String metaStr;
  serializeJson(meta, metaStr);

  File metaFile = LittleFS.open(kMetaFilePath, FILE_WRITE);
  if (!metaFile) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Impossible d'ecrire les metadonnees d'application.";
    return false;
  }
  size_t metaWritten = metaFile.write(reinterpret_cast<const uint8_t*>(metaStr.c_str()), metaStr.length());
  metaFile.close();

  if (metaWritten != metaStr.length()) {
    outErrorCode = "STORAGE_FAILED";
    outErrorMessage = "Ecriture incomplete des metadonnees d'application.";
    return false;
  }

  // Vérification par relecture
  String verifyId, verifyJson, verifyErrCode, verifyErrMsg;
  if (!loadApplication(verifyId, verifyJson, verifyErrCode, verifyErrMsg) || verifyId != appId) {
    outErrorCode = "STORAGE_VERIFY_FAILED";
    outErrorMessage = "Echec de verification apres enregistrement LittleFS.";
    return false;
  }

  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ApplicationStorage::loadApplication(String& outAppId,
                                         String& outRawJson,
                                         String& outErrorCode,
                                         String& outErrorMessage) {
  outAppId = "";
  outRawJson = "";
  if (!mounted_) {
    outErrorCode = "STORAGE_UNAVAILABLE";
    outErrorMessage = "Stockage LittleFS indisponible.";
    return false;
  }
  if (!hasSavedApplication()) {
    outErrorCode = "NO_SAVED_APPLICATION";
    outErrorMessage = "Aucune application enregistree.";
    return false;
  }

  File metaFile = LittleFS.open(kMetaFilePath, FILE_READ);
  if (!metaFile) {
    outErrorCode = "STORAGE_READ_FAILED";
    outErrorMessage = "Impossible de lire meta.json.";
    return false;
  }
  String metaStr = metaFile.readString();
  metaFile.close();

  JsonDocument metaDoc;
  if (deserializeJson(metaDoc, metaStr) || !metaDoc.is<JsonObject>()) {
    outErrorCode = "CORRUPT_METADATA";
    outErrorMessage = "Metadonnees d'application corrompues.";
    return false;
  }

  String savedId = metaDoc["activeId"] | "";
  String expectedCrc = metaDoc["crc32"] | "";
  size_t expectedBytes = metaDoc["bytes"] | 0;

  if (savedId.isEmpty() || expectedBytes == 0 || expectedBytes > kMaxApplicationJsonBytes) {
    outErrorCode = "CORRUPT_METADATA";
    outErrorMessage = "Metadonnees d'application invalides.";
    return false;
  }

  File appFile = LittleFS.open(kAppFilePath, FILE_READ);
  if (!appFile) {
    outErrorCode = "STORAGE_READ_FAILED";
    outErrorMessage = "Impossible de lire active_app.json.";
    return false;
  }
  String raw = appFile.readString();
  appFile.close();

  if (raw.length() != expectedBytes) {
    outErrorCode = "CORRUPT_APPLICATION";
    outErrorMessage = "Taille incoherente du fichier d'application.";
    return false;
  }

  uint32_t actualCrc = computeCrc32(reinterpret_cast<const uint8_t*>(raw.c_str()), raw.length());
  if (!expectedCrc.isEmpty() && crc32ToHex(actualCrc) != expectedCrc) {
    outErrorCode = "CORRUPT_APPLICATION";
    outErrorMessage = "Somme de controle CRC32 invalide.";
    return false;
  }

  outAppId = savedId;
  outRawJson = std::move(raw);
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ApplicationStorage::clearSavedApplication() {
  if (!mounted_) return false;
  bool ok = true;
  if (LittleFS.exists(kAppFilePath)) ok = LittleFS.remove(kAppFilePath) && ok;
  if (LittleFS.exists(kMetaFilePath)) ok = LittleFS.remove(kMetaFilePath) && ok;
  return ok;
}

}  // namespace vkstudio
