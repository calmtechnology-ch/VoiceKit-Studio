#include "ApplicationManager.h"
#include "AppConfig.h"
#include "Version.h"

namespace vkstudio {

namespace {

const char* kDefaultAssistantJson =
    "{\"schemaVersion\":1,\"id\":\"personal-assistant\",\"version\":\"1.0.0\","
    "\"name\":{\"fr\":\"Assistant personnel\",\"en\":\"Personal Assistant\"},"
    "\"type\":\"assistant\",\"capabilities\":[\"display\",\"touch\",\"microphone\",\"speaker\"]}";

}  // namespace

void ApplicationManager::begin(ConfigManager* configManager,
                               VoiceController* voiceController,
                               DisplayUI* displayUi,
                               ApplicationManagerCallbacks callbacks) {
  callbacks_ = std::move(callbacks);

  // Capacités matérielles réelles du M5Stack CoreS3
  hwCaps_.display = true;
  hwCaps_.touch = true;
  hwCaps_.microphone = true;
  hwCaps_.speaker = true;
  hwCaps_.buttons = false;
  hwCaps_.leds = false;
  hwCaps_.storage = storage_.begin();
  hwCaps_.sensors = false;

  assistantApp_.bind(configManager, voiceController, displayUi);

  QuizAppCallbacks quizCbs;
  quizCbs.onEmitEvent = callbacks_.onEmitEvent;
  quizCbs.onReturnToAssistant = [this]() {
    String errCode, errMsg;
    // Un retour depuis l'écran du CoreS3 remet l'assistant personnel actif
    // (et enregistre ce choix uniquement si on n'est pas en mode prévisualisation temporaire)
    activatePersonalAssistant(!isPreview_, errCode, errMsg);
  };
  quizApp_.bind(voiceController, &hwCaps_, std::move(quizCbs));

  // Tentative de restauration de l'application enregistrée (fonctionnement autonome)
  String savedId, savedJson, errCode, errMsg;
  if (storage_.isMounted() && storage_.loadApplication(savedId, savedJson, errCode, errMsg)) {
    if (savedId != "personal-assistant" &&
        switchToApplication(savedJson, false, false, errCode, errMsg)) {
      persistedAppId_ = savedId;
      return;
    }
    if (savedId != "personal-assistant") {
      // Application enregistrée invalide ou corrompue -> repli sûr sur l'assistant personnel
      storage_.clearSavedApplication();
      emitApplicationError("CORRUPT_SAVED_APP", "Repli automatique vers l'assistant personnel.");
    }
  }

  // Par défaut au premier démarrage : Assistant personnel
  persistedAppId_ = "personal-assistant";
  activeApp_ = &assistantApp_;
  isPreview_ = false;
  assistantApp_.start();
  state_ = ApplicationState::RUNNING;
}

void ApplicationManager::update() {
  // Expiration d'un transfert fragmenté abandonné
  if (transfer_.active && (millis() - transfer_.lastActivityMs) > kAppTransferTimeoutMs) {
    resetTransfer();
    emitApplicationError("TRANSFER_TIMEOUT", "Transfert d'application expire.");
  }

  if (activeApp_ && (state_ == ApplicationState::RUNNING || state_ == ApplicationState::PREVIEW)) {
    activeApp_->update();
  }
}

void ApplicationManager::handleStop() {
  if (activeApp_) {
    ApplicationEvent ev;
    ev.type = ApplicationEventType::STOP_REQUESTED;
    activeApp_->handleEvent(ev);
  }
}

void ApplicationManager::onDisplayOverlayDismissed() {
  if (activeApp_ == &quizApp_) {
    quizApp_.invalidateView();
  }
}

bool ApplicationManager::activeAppOwnsDisplay() const {
  return activeApp_ != nullptr && activeApp_->ownsDisplay();
}

void ApplicationManager::emitEvent(const char* name, std::function<void(JsonObject)> fillData) {
  if (callbacks_.onEmitEvent) {
    callbacks_.onEmitEvent(name, std::move(fillData));
  }
}

void ApplicationManager::emitApplicationError(const char* code, const String& msg) {
  metrics_.lastErrorCount++;
  emitEvent("application_error", [code, msg](JsonObject d) {
    d["code"] = code ? code : "APPLICATION_ERROR";
    d["message"] = msg;
  });
}

void ApplicationManager::emitApplicationChanged(const char* reason) {
  emitEvent("application_changed", [this, reason](JsonObject d) {
    d["id"] = activeAppId();
    d["type"] = activeApp_ ? activeApp_->type() : "assistant";
    d["state"] = applicationStateToString(state_);
    d["preview"] = isPreview_;
    d["persistedId"] = persistedAppId_;
    if (reason) d["reason"] = reason;
  });
}

bool ApplicationManager::validateApplication(const String& rawJson,
                                             ValidatedAppMeta& outMeta,
                                             String& outErrorCode,
                                             String& outErrorMessage) const {
  return ApplicationValidator::validateRawJson(
      rawJson, hwCaps_, outMeta, nullptr, outErrorCode, outErrorMessage);
}

bool ApplicationManager::switchToApplication(const String& rawJson,
                                             bool previewMode,
                                             bool persistToStorage,
                                             String& outErrorCode,
                                             String& outErrorMessage) {
  const uint32_t tStart = millis();

  // 1. Validation complète AVANT de toucher à l'application active
  ValidatedAppMeta meta;
  if (!ApplicationValidator::validateRawJson(
          rawJson, hwCaps_, meta, nullptr, outErrorCode, outErrorMessage)) {
    emitApplicationError(outErrorCode.c_str(), outErrorMessage);
    return false;
  }

  ApplicationBase* target = nullptr;
  if (meta.type == "assistant") {
    target = &assistantApp_;
  } else if (meta.type == "quiz") {
    target = &quizApp_;
  } else {
    outErrorCode = "UNSUPPORTED_APP_TYPE";
    outErrorMessage = "Type d'application non supporte : " + meta.type;
    emitApplicationError(outErrorCode.c_str(), outErrorMessage);
    return false;
  }

  // 2. Chargement dans l'instance cible (sans perturber l'app active si échec)
  const uint32_t tLoadStart = millis();
  if (!target->load(rawJson, outErrorCode, outErrorMessage)) {
    emitApplicationError(outErrorCode.c_str(), outErrorMessage);
    return false;
  }
  metrics_.lastLoadDurationMs = millis() - tLoadStart;

  // 3. Persistance si activation durable demandée
  if (persistToStorage) {
    if (meta.type == "assistant") {
      storage_.clearSavedApplication();
      persistedAppId_ = "personal-assistant";
    } else {
      if (!storage_.saveApplication(meta.id, rawJson, outErrorCode, outErrorMessage)) {
        emitApplicationError(outErrorCode.c_str(), outErrorMessage);
        return false;
      }
      persistedAppId_ = meta.id;
    }
  }

  // 4. Arrêt propre de l'application précédente
  if (activeApp_ && activeApp_ != target) {
    activeApp_->stop();
  } else if (activeApp_ == target) {
    activeApp_->stop();
  }

  // 5. Démarrage de la nouvelle application
  if (target == &quizApp_) {
    quizApp_.setPreviewMode(previewMode);
  }
  activeApp_ = target;
  isPreview_ = previewMode;
  if (!activeApp_->start()) {
    // Repli sûr sur l'assistant personnel
    activeApp_ = &assistantApp_;
    isPreview_ = false;
    assistantApp_.start();
    state_ = ApplicationState::RUNNING;
    outErrorCode = "APP_START_FAILED";
    outErrorMessage = "Impossible de demarrer l'application, retour a l'assistant.";
    emitApplicationError(outErrorCode.c_str(), outErrorMessage);
    return false;
  }

  state_ = previewMode ? ApplicationState::PREVIEW : ApplicationState::RUNNING;
  metrics_.lastSwitchDurationMs = millis() - tStart;
  metrics_.switchCount++;

  emitEvent("application_loaded", [this, &meta, previewMode](JsonObject d) {
    d["id"] = meta.id;
    d["type"] = meta.type;
    d["version"] = meta.version;
    d["preview"] = previewMode;
    d["loadDurationMs"] = metrics_.lastLoadDurationMs;
  });

  emitEvent("application_started", [this, &meta, previewMode](JsonObject d) {
    d["id"] = meta.id;
    d["type"] = meta.type;
    d["preview"] = previewMode;
  });

  emitApplicationChanged(previewMode ? "preview" : "activate");
  return true;
}

bool ApplicationManager::previewApplication(const String& rawJson,
                                            String& outErrorCode,
                                            String& outErrorMessage) {
  return switchToApplication(rawJson, true, false, outErrorCode, outErrorMessage);
}

bool ApplicationManager::activateApplication(const String& rawJson,
                                             String& outErrorCode,
                                             String& outErrorMessage) {
  return switchToApplication(rawJson, false, true, outErrorCode, outErrorMessage);
}

bool ApplicationManager::activatePersonalAssistant(bool persist,
                                                   String& outErrorCode,
                                                   String& outErrorMessage) {
  return switchToApplication(
      String(kDefaultAssistantJson), false, persist, outErrorCode, outErrorMessage);
}

bool ApplicationManager::stopApplication(String& outErrorCode, String& outErrorMessage) {
  const String stoppedId = activeAppId();
  if (activeApp_) {
    activeApp_->stop();
  }
  emitEvent("application_stopped", [stoppedId](JsonObject d) {
    d["id"] = stoppedId;
  });

  // Si on était en prévisualisation, restaurer l'application persistée ; sinon revenir à l'assistant
  if (isPreview_ && persistedAppId_ != "personal-assistant") {
    return restoreApplication(outErrorCode, outErrorMessage);
  }
  return activatePersonalAssistant(false, outErrorCode, outErrorMessage);
}

bool ApplicationManager::restoreApplication(String& outErrorCode, String& outErrorMessage) {
  String savedId, savedJson;
  if (storage_.isMounted() && storage_.loadApplication(savedId, savedJson, outErrorCode, outErrorMessage)) {
    if (savedId != "personal-assistant") {
      persistedAppId_ = savedId;
      return switchToApplication(savedJson, false, false, outErrorCode, outErrorMessage);
    }
  }
  persistedAppId_ = "personal-assistant";
  return activatePersonalAssistant(false, outErrorCode, outErrorMessage);
}

void ApplicationManager::resetTransfer() {
  transfer_.active = false;
  transfer_.transferId = "";
  transfer_.mode = "";
  transfer_.expectedBytes = 0;
  transfer_.expectedChunks = 0;
  transfer_.receivedChunks = 0;
  transfer_.expectedCrc32 = "";
  transfer_.buffer = "";
  transfer_.lastActivityMs = 0;
}

bool ApplicationManager::transferBegin(const String& transferId,
                                       const String& mode,
                                       size_t totalBytes,
                                       uint16_t totalChunks,
                                       const String& expectedCrc32,
                                       String& outErrorCode,
                                       String& outErrorMessage) {
  if (transferId.isEmpty() || transferId.length() > 48) {
    outErrorCode = "INVALID_TRANSFER";
    outErrorMessage = "Identifiant de transfert invalide.";
    return false;
  }
  if (mode != "validate" && mode != "preview" && mode != "activate") {
    outErrorCode = "INVALID_TRANSFER";
    outErrorMessage = "Mode de transfert invalide (validate, preview ou activate).";
    return false;
  }
  if (totalBytes == 0 || totalBytes > kMaxApplicationJsonBytes) {
    outErrorCode = "APPLICATION_TOO_LARGE";
    outErrorMessage = "Taille de transfert hors limites (max 32 Ko).";
    return false;
  }
  if (totalChunks == 0 || totalChunks > 64) {
    outErrorCode = "INVALID_TRANSFER";
    outErrorMessage = "Nombre de blocs invalide (1..64).";
    return false;
  }

  resetTransfer();
  transfer_.active = true;
  transfer_.transferId = transferId;
  transfer_.mode = mode;
  transfer_.expectedBytes = totalBytes;
  transfer_.expectedChunks = totalChunks;
  transfer_.receivedChunks = 0;
  transfer_.expectedCrc32 = expectedCrc32;
  transfer_.expectedCrc32.toLowerCase();
  if (!transfer_.buffer.reserve(totalBytes + 16)) {
    resetTransfer();
    outErrorCode = "OUT_OF_MEMORY";
    outErrorMessage = "Memoire insuffisante pour preparer le transfert.";
    return false;
  }
  transfer_.lastActivityMs = millis();
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ApplicationManager::transferChunk(const String& transferId,
                                       uint16_t index,
                                       const String& chunkData,
                                       size_t& outReceivedBytes,
                                       String& outErrorCode,
                                       String& outErrorMessage) {
  outReceivedBytes = 0;
  if (!transfer_.active || transfer_.transferId != transferId) {
    outErrorCode = "TRANSFER_NOT_FOUND";
    outErrorMessage = "Aucun transfert actif correspondant a cet identifiant.";
    return false;
  }
  if (index != transfer_.receivedChunks) {
    outErrorCode = "TRANSFER_SEQUENCE_ERROR";
    outErrorMessage = "Bloc hors sequence recu.";
    return false;
  }
  if (transfer_.buffer.length() + chunkData.length() > transfer_.expectedBytes) {
    resetTransfer();
    outErrorCode = "TRANSFER_OVERFLOW";
    outErrorMessage = "Donnees recues superieures a la taille annoncee.";
    return false;
  }

  transfer_.buffer += chunkData;
  transfer_.receivedChunks++;
  transfer_.lastActivityMs = millis();
  outReceivedBytes = transfer_.buffer.length();
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ApplicationManager::transferCommit(const String& transferId,
                                        ValidatedAppMeta& outMeta,
                                        String& outMode,
                                        String& outErrorCode,
                                        String& outErrorMessage) {
  if (!transfer_.active || transfer_.transferId != transferId) {
    outErrorCode = "TRANSFER_NOT_FOUND";
    outErrorMessage = "Transfert introuvable ou expire.";
    return false;
  }
  if (transfer_.receivedChunks != transfer_.expectedChunks ||
      transfer_.buffer.length() != transfer_.expectedBytes) {
    resetTransfer();
    outErrorCode = "TRANSFER_INCOMPLETE";
    outErrorMessage = "Transfert incomplet avant validation.";
    return false;
  }

  if (!transfer_.expectedCrc32.isEmpty()) {
    uint32_t actualCrc = computeCrc32(
        reinterpret_cast<const uint8_t*>(transfer_.buffer.c_str()), transfer_.buffer.length());
    if (crc32ToHex(actualCrc) != transfer_.expectedCrc32) {
      resetTransfer();
      outErrorCode = "CHECKSUM_MISMATCH";
      outErrorMessage = "Somme de controle CRC32 invalide apres transfert USB.";
      return false;
    }
  }

  String payload = std::move(transfer_.buffer);
  outMode = transfer_.mode;
  resetTransfer();

  if (!validateApplication(payload, outMeta, outErrorCode, outErrorMessage)) {
    return false;
  }

  if (outMode == "validate") {
    return true;
  }
  if (outMode == "preview") {
    return previewApplication(payload, outErrorCode, outErrorMessage);
  }
  if (outMode == "activate") {
    return activateApplication(payload, outErrorCode, outErrorMessage);
  }

  outErrorCode = "INVALID_TRANSFER";
  outErrorMessage = "Mode de transfert inconnu.";
  return false;
}

void ApplicationManager::transferAbort(const String& transferId) {
  if (!transfer_.active) return;
  if (transferId.isEmpty() || transfer_.transferId == transferId) {
    resetTransfer();
  }
}

void ApplicationManager::writeApplicationsJson(JsonObject obj) const {
  obj["engineVersion"] = kApplicationEngineVersion;
  obj["schemaVersion"] = kApplicationSchemaVersion;
  obj["activeId"] = activeAppId();
  obj["persistedId"] = persistedAppId_;
  obj["preview"] = isPreview_;
  obj["maxApplicationBytes"] = kMaxApplicationJsonBytes;

  JsonArray caps = obj["hardwareCapabilities"].to<JsonArray>();
  hwCaps_.writeToJson(caps);

  JsonArray supportedTypes = obj["supportedTypes"].to<JsonArray>();
  supportedTypes.add("assistant");
  supportedTypes.add("quiz");

  JsonArray apps = obj["applications"].to<JsonArray>();
  JsonObject a1 = apps.add<JsonObject>();
  a1["id"] = assistantApp_.id();
  a1["type"] = assistantApp_.type();
  a1["version"] = assistantApp_.version();
  a1["active"] = (activeApp_ == &assistantApp_);
  a1["persisted"] = (persistedAppId_ == assistantApp_.id());

  if (activeApp_ == &quizApp_ || persistedAppId_ == quizApp_.id()) {
    JsonObject a2 = apps.add<JsonObject>();
    a2["id"] = quizApp_.id();
    a2["type"] = quizApp_.type();
    a2["version"] = quizApp_.version();
    a2["active"] = (activeApp_ == &quizApp_);
    a2["persisted"] = (persistedAppId_ == quizApp_.id());
  }
}

void ApplicationManager::writeActiveApplicationJson(JsonObject obj) const {
  obj["id"] = activeAppId();
  obj["type"] = activeApp_ ? activeApp_->type() : "assistant";
  obj["version"] = activeApp_ ? activeApp_->version() : "1.0.0";
  obj["nameFr"] = activeApp_ ? activeApp_->nameFr() : "Assistant personnel";
  obj["nameEn"] = activeApp_ ? activeApp_->nameEn() : "Personal Assistant";
  obj["state"] = applicationStateToString(state_);
  obj["preview"] = isPreview_;
  obj["persistedId"] = persistedAppId_;
}

void ApplicationManager::writeApplicationStatusJson(JsonObject obj) const {
  writeActiveApplicationJson(obj);
  if (activeApp_) {
    JsonObject appState = obj["runtime"].to<JsonObject>();
    activeApp_->writeStatusJson(appState);
  }
}

void ApplicationManager::writeApplicationConfigJson(JsonObject obj) const {
  obj["id"] = activeAppId();
  obj["type"] = activeApp_ ? activeApp_->type() : "assistant";
  if (activeApp_) {
    JsonObject cfg = obj["config"].to<JsonObject>();
    activeApp_->writeConfigJson(cfg);
  }
}

void ApplicationManager::writeDiagnosticsJson(JsonObject obj) const {
  obj["activeAppId"] = activeAppId();
  obj["persistedAppId"] = persistedAppId_;
  obj["appPreview"] = isPreview_;
  obj["appLoadDurationMs"] = metrics_.lastLoadDurationMs;
  obj["appSwitchDurationMs"] = metrics_.lastSwitchDurationMs;
  obj["appSwitchCount"] = metrics_.switchCount;
  obj["appStorageMounted"] = storage_.isMounted();
}

}  // namespace vkstudio
