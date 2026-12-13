#include "SetupManager.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <esp_system.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <time.h>
#include "ProfileManager.h"

namespace vkstudio {

namespace {

constexpr uint32_t kWifiTestTimeoutMs = 12000;
constexpr uint32_t kWifiScanTimeoutMs = 10000;
constexpr uint32_t kWifiAutoReconnectIntervalMs = 10000;
constexpr uint32_t kWifiConnectAttemptTimeoutMs = 12000;
constexpr uint32_t kSetupDoneDisplayMs = 2500;

}  // namespace

void SetupManager::begin(CredentialsManager* creds, SetupManagerEvents events) {
  creds_ = creds;
  events_ = std::move(events);

  // Ne jamais laisser le SDK Wi-Fi ESP32 écrire silencieusement les identifiants en NVS interne
  WiFi.persistent(false);
  WiFi.setAutoReconnect(false);
  WiFi.mode(WIFI_STA);

  if (creds_ && creds_->isWifiConfigured()) {
    startAutoWifiConnect();
  } else {
    uiInfoLine_ = "Connecte-moi a VoiceKit Studio";
  }
}

bool SetupManager::isUsbConfigAuthorized() const {
  if (authExpiresMs_ == 0) return false;
  return static_cast<int32_t>(authExpiresMs_ - millis()) > 0;
}

uint32_t SetupManager::getAuthRemainingMs() const {
  if (!isUsbConfigAuthorized()) return 0;
  return authExpiresMs_ - millis();
}

void SetupManager::requestPhysicalAuthorization(const String& reason) {
  authPending_ = true;
  authReason_ = reason.isEmpty() ? "Modification de configuration USB" : reason;
  uiInfoLine_ = "Touche AUTORISER pour confirmer";
  emitEvent("setup_changed", [this](JsonObject d) {
    writeSetupStatusJson(d);
  });
}

void SetupManager::grantPhysicalAuthorization(uint32_t durationMs) {
  authPending_ = false;
  authReason_ = "";
  authExpiresMs_ = millis() + durationMs;
  uiInfoLine_ = "Configuration USB autorisee";
  emitEvent("setup_changed", [this](JsonObject d) {
    writeSetupStatusJson(d);
  });
}

void SetupManager::revokePhysicalAuthorization() {
  authPending_ = false;
  authReason_ = "";
  authExpiresMs_ = 0;
}

void SetupManager::onTouchAction() {
  if (authPending_) {
    grantPhysicalAuthorization(120000);
    return;
  }
  if (isSetupRequired()) {
    // En premier démarrage, toucher [ Configuration USB ] autorise 5 minutes de configuration fluide
    grantPhysicalAuthorization(300000);
    transientState_ = SetupUiState::WAITING_PC;
    transientUntilMs_ = millis() + 300000;
    uiInfoLine_ = "Pret pour VoiceKit Studio (USB)";
  }
}

bool SetupManager::isSetupRequired() const {
  if (!creds_) return true;
  return !creds_->isMinimallyConfigured();
}

SetupUiState SetupManager::getUiState() const {
  if (authPending_) return SetupUiState::AUTHORIZING;
  if (wifiTestInProgress_) return SetupUiState::WIFI_CONNECTING;
  if (providerTestRunning_) return SetupUiState::AI_CHECKING;
  if (transientState_ != SetupUiState::NONE &&
      static_cast<int32_t>(transientUntilMs_ - millis()) > 0) {
    if (transientState_ == SetupUiState::DONE || isSetupRequired()) {
      return transientState_;
    }
  }
  if (isSetupRequired()) {
    return isUsbConfigAuthorized() ? SetupUiState::WAITING_PC : SetupUiState::SETUP_REQUIRED;
  }
  return SetupUiState::NONE;
}

const char* SetupManager::getUiStateCode() const {
  switch (getUiState()) {
    case SetupUiState::SETUP_REQUIRED:  return "SETUP_REQUIRED";
    case SetupUiState::WAITING_PC:      return "WAITING_PC";
    case SetupUiState::AUTHORIZING:     return "AUTHORIZING";
    case SetupUiState::RECEIVING:       return "RECEIVING";
    case SetupUiState::WIFI_CONNECTING: return "WIFI_CONNECTING";
    case SetupUiState::AI_CHECKING:     return "AI_CHECKING";
    case SetupUiState::DONE:            return "DONE";
    case SetupUiState::ERROR:           return "ERROR";
    case SetupUiState::NONE:
    default:                            return "READY";
  }
}

void SetupManager::startAutoWifiConnect() {
  if (!creds_ || !creds_->isWifiConfigured()) return;
  if (wifiTestInProgress_ || wifiScanInProgress_) return;

  WiFi.mode(WIFI_STA);
  WiFi.disconnect(false, false);
  WiFi.begin(creds_->getWifiSsid().c_str(), creds_->getWifiPassword().c_str());
  wifiAutoConnecting_ = true;
  wifiConnectStartedMs_ = millis();
  lastWifiReconnectAttemptMs_ = millis();
}

void SetupManager::applyCurrentWifiCredentials() {
  ntpConfigured_ = false;
  if (creds_ && creds_->isWifiConfigured()) {
    startAutoWifiConnect();
  } else {
    disconnectWifi();
  }
}

void SetupManager::disconnectWifi() {
  wifiAutoConnecting_ = false;
  ntpConfigured_ = false;
  WiFi.disconnect(false, false);
}

void SetupManager::startNtpIfNeeded() {
  if (ntpConfigured_ || WiFi.status() != WL_CONNECTED) return;
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  ntpConfigured_ = true;
}

void SetupManager::pollWifiAutoReconnect() {
  if (wifiTestInProgress_ || wifiScanInProgress_) return;
  if (!creds_ || !creds_->isWifiConfigured()) return;

  wl_status_t st = WiFi.status();
  if (st == WL_CONNECTED) {
    wifiAutoConnecting_ = false;
    startNtpIfNeeded();
    return;
  }

  uint32_t now = millis();
  if (wifiAutoConnecting_ && (now - wifiConnectStartedMs_) < kWifiConnectAttemptTimeoutMs) {
    return;
  }
  wifiAutoConnecting_ = false;

  if ((now - lastWifiReconnectAttemptMs_) >= kWifiAutoReconnectIntervalMs) {
    startAutoWifiConnect();
  }
}

bool SetupManager::startWifiScan(String& outErrorCode, String& outErrorMessage) {
  if (wifiTestInProgress_ || providerTestRunning_) {
    outErrorCode = "BUSY";
    outErrorMessage = "Une verification reseau est deja en cours.";
    return false;
  }
  if (wifiScanInProgress_) {
    outErrorCode = "BUSY";
    outErrorMessage = "Recherche Wi-Fi deja en cours.";
    return false;
  }

  WiFi.mode(WIFI_STA);
  WiFi.scanDelete();
  int16_t res = WiFi.scanNetworks(true, false);
  if (res == WIFI_SCAN_FAILED) {
    outErrorCode = "WIFI_SCAN_FAILED";
    outErrorMessage = "Impossible de lancer la recherche des reseaux Wi-Fi.";
    return false;
  }

  wifiScanInProgress_ = true;
  wifiScanStartedMs_ = millis();
  return true;
}

void SetupManager::pollWifiScan() {
  if (!wifiScanInProgress_) return;

  int16_t n = WiFi.scanComplete();
  if (n == WIFI_SCAN_RUNNING) {
    if ((millis() - wifiScanStartedMs_) > kWifiScanTimeoutMs) {
      wifiScanInProgress_ = false;
      WiFi.scanDelete();
      emitEvent("wifi_scan_result", [](JsonObject d) {
        d["ok"] = false;
        d["error"] = "WIFI_SCAN_TIMEOUT";
        d["message"] = "Delai depasse lors de la recherche des reseaux Wi-Fi.";
      });
    }
    return;
  }

  wifiScanInProgress_ = false;
  if (n < 0) {
    WiFi.scanDelete();
    emitEvent("wifi_scan_result", [](JsonObject d) {
      d["ok"] = false;
      d["error"] = "WIFI_SCAN_FAILED";
      d["message"] = "Impossible de lire les reseaux Wi-Fi detectes.";
    });
    return;
  }

  // Déduplication par SSID en conservant le meilleur signal RSSI
  struct NetEntry {
    String ssid;
    int32_t rssi;
    bool open;
    int32_t channel;
  };
  constexpr size_t kMaxNets = 20;
  NetEntry nets[kMaxNets];
  size_t netCount = 0;

  for (int16_t i = 0; i < n; ++i) {
    String ssid = WiFi.SSID(i);
    ssid.trim();
    if (ssid.isEmpty()) continue;
    int32_t rssi = WiFi.RSSI(i);
    bool isOpen = (WiFi.encryptionType(i) == WIFI_AUTH_OPEN);
    int32_t channel = WiFi.channel(i);

    bool found = false;
    for (size_t j = 0; j < netCount; ++j) {
      if (nets[j].ssid == ssid) {
        if (rssi > nets[j].rssi) {
          nets[j].rssi = rssi;
          nets[j].open = isOpen;
          nets[j].channel = channel;
        }
        found = true;
        break;
      }
    }
    if (!found && netCount < kMaxNets) {
      nets[netCount++] = {ssid, rssi, isOpen, channel};
    }
  }
  WiFi.scanDelete();

  // Tri décroissant par force du signal
  for (size_t i = 0; i < netCount; ++i) {
    for (size_t j = i + 1; j < netCount; ++j) {
      if (nets[j].rssi > nets[i].rssi) {
        NetEntry tmp = nets[i];
        nets[i] = nets[j];
        nets[j] = tmp;
      }
    }
  }

  emitEvent("wifi_scan_result", [&nets, netCount](JsonObject d) {
    d["ok"] = true;
    d["band24GhzOnly"] = true;
    JsonArray arr = d["networks"].to<JsonArray>();
    for (size_t i = 0; i < netCount; ++i) {
      JsonObject item = arr.add<JsonObject>();
      item["ssid"] = nets[i].ssid;
      item["rssi"] = nets[i].rssi;
      item["open"] = nets[i].open;
      item["channel"] = nets[i].channel;
    }
  });
}

bool SetupManager::startWifiTest(const String& ssid,
                                 const String& password,
                                 bool saveOnSuccess,
                                 bool keepExistingPasswordIfEmpty,
                                 String& outErrorCode,
                                 String& outErrorMessage) {
  if (wifiTestInProgress_ || providerTestRunning_) {
    outErrorCode = "BUSY";
    outErrorMessage = "Une verification reseau est deja en cours.";
    return false;
  }

  String effectivePass = password;
  if (effectivePass.isEmpty() && keepExistingPasswordIfEmpty && creds_ && ssid == creds_->getWifiSsid()) {
    effectivePass = creds_->getWifiPassword();
  }

  if (!CredentialsManager::validateWifiCredentials(ssid, effectivePass, outErrorCode, outErrorMessage)) {
    return false;
  }

  if (saveOnSuccess && !isUsbConfigAuthorized()) {
    requestPhysicalAuthorization("Enregistrement du reseau Wi-Fi");
    outErrorCode = "AUTH_REQUIRED";
    outErrorMessage = "Touche Autoriser sur l'ecran du CoreS3 pour confirmer la configuration Wi-Fi.";
    return false;
  }

  // Préserver les anciens identifiants fonctionnels pour repli automatique si échec
  prevWifiWasConfigured_ = creds_ && creds_->isWifiConfigured();
  prevWifiSsid_ = prevWifiWasConfigured_ ? creds_->getWifiSsid() : "";
  prevWifiPassword_ = prevWifiWasConfigured_ ? creds_->getWifiPassword() : "";

  if (events_.onSuspendVoiceSession) {
    events_.onSuspendVoiceSession();
  }

  wifiTestInProgress_ = true;
  wifiTestSaveOnSuccess_ = saveOnSuccess;
  wifiTestSsid_ = ssid;
  wifiTestPassword_ = effectivePass;
  wifiTestStartedMs_ = millis();
  uiInfoLine_ = "Connexion au Wi-Fi...";

  WiFi.mode(WIFI_STA);
  WiFi.disconnect(false, false);
  WiFi.begin(wifiTestSsid_.c_str(), wifiTestPassword_.c_str());
  return true;
}

bool SetupManager::checkInternetReachable() {
  IPAddress resolved;
  if (WiFi.hostByName("generativelanguage.googleapis.com", resolved) == 1) {
    return true;
  }
  if (WiFi.hostByName("api.openai.com", resolved) == 1) {
    return true;
  }
  return false;
}

void SetupManager::pollWifiTest() {
  if (!wifiTestInProgress_) return;

  wl_status_t st = WiFi.status();
  uint32_t elapsed = millis() - wifiTestStartedMs_;

  bool done = false;
  bool connected = false;
  String statusCode = "WIFI_CONNECT_FAILED";
  String message = "Connexion au reseau Wi-Fi impossible.";

  if (st == WL_CONNECTED) {
    done = true;
    connected = true;
  } else if (st == WL_NO_SSID_AVAIL) {
    done = true;
    statusCode = "WIFI_NOT_FOUND";
    message = "Reseau Wi-Fi introuvable (verifie qu'il s'agit bien d'un reseau 2,4 GHz).";
  } else if (st == WL_CONNECT_FAILED) {
    done = true;
    statusCode = "WIFI_AUTH_FAILED";
    message = "Mot de passe Wi-Fi incorrect ou connexion refusee par le routeur.";
  } else if (elapsed >= kWifiTestTimeoutMs) {
    done = true;
    statusCode = "WIFI_CONNECT_FAILED";
    message = "Impossible de joindre le reseau Wi-Fi dans le delai imparti.";
  }

  if (!done) return;

  wifiTestInProgress_ = false;
  bool internetOk = false;
  bool saved = false;
  int32_t rssi = 0;

  if (connected) {
    rssi = WiFi.RSSI();
    ntpConfigured_ = false;
    startNtpIfNeeded();
    internetOk = checkInternetReachable();
    if (!internetOk) {
      statusCode = "NO_INTERNET";
      message = "Connecte au Wi-Fi, mais Internet semble inaccessible.";
    } else {
      statusCode = "OK";
      message = "CoreS3 connecte au Wi-Fi.";
    }

    if (wifiTestSaveOnSuccess_ && creds_) {
      String errCode, errMsg;
      if (creds_->saveWifiCredentials(wifiTestSsid_, wifiTestPassword_, false, errCode, errMsg)) {
        saved = true;
        if (events_.onCredentialsChanged) events_.onCredentialsChanged();
      } else {
        statusCode = errCode;
        message = errMsg;
      }
    } else if (!wifiTestSaveOnSuccess_ && prevWifiWasConfigured_ && prevWifiSsid_ != wifiTestSsid_) {
      // Test sans enregistrement : rétablir l'ancien réseau fonctionnel
      WiFi.disconnect(false, false);
      WiFi.begin(prevWifiSsid_.c_str(), prevWifiPassword_.c_str());
    }
  } else {
    // Échec : restaurer l'ancienne configuration Wi-Fi fonctionnelle si elle existait
    if (prevWifiWasConfigured_) {
      WiFi.disconnect(false, false);
      WiFi.begin(prevWifiSsid_.c_str(), prevWifiPassword_.c_str());
      wifiAutoConnecting_ = true;
      wifiConnectStartedMs_ = millis();
    } else {
      WiFi.disconnect(false, false);
    }
  }

  // Effacer le mot de passe temporaire de la RAM dès la fin du test
  wifiTestPassword_ = "";
  prevWifiPassword_ = "";

  if (events_.onResumeVoiceSession) {
    events_.onResumeVoiceSession();
  }

  uiInfoLine_ = connected ? "Wi-Fi connecte" : "Echec connexion Wi-Fi";
  emitEvent("wifi_test_result", [connected, internetOk, saved, rssi, statusCode, message, this](JsonObject d) {
    d["ok"] = connected && internetOk;
    d["connected"] = connected;
    d["internetReachable"] = internetOk;
    d["saved"] = saved;
    d["ssid"] = wifiTestSsid_;
    d["rssiDbm"] = rssi;
    d["code"] = statusCode;
    d["message"] = message;
  });
}

int SetupManager::performProviderHttpsCheck(const String& provider,
                                            const String& apiKey,
                                            String& outStatusCode,
                                            String& outMessage) {
  WiFiClientSecure client;
  client.setInsecure();
  client.setTimeout(8000);

  const bool isOpenAi = (provider == "openai");
  const char* host = isOpenAi ? "api.openai.com" : "generativelanguage.googleapis.com";

  if (!client.connect(host, 443)) {
    outStatusCode = "NETWORK_ERROR";
    outMessage = isOpenAi ? "Impossible de joindre le service OpenAI." : "Impossible de joindre le service Gemini.";
    return 0;
  }

  if (isOpenAi) {
    client.print("GET /v1/models HTTP/1.1\r\n");
    client.print("Host: api.openai.com\r\n");
    client.print("Authorization: Bearer ");
    client.print(apiKey);
    client.print("\r\n");
    client.print("Connection: close\r\n\r\n");
  } else {
    client.print("GET /v1beta/models?pageSize=1&key=");
    client.print(apiKey);
    client.print(" HTTP/1.1\r\n");
    client.print("Host: generativelanguage.googleapis.com\r\n");
    client.print("Connection: close\r\n\r\n");
  }

  uint32_t waitStart = millis();
  while (!client.available() && client.connected() && (millis() - waitStart) < 8000) {
    vTaskDelay(pdMS_TO_TICKS(20));
  }

  String statusLine = client.readStringUntil('\n');
  client.stop();
  statusLine.trim();

  int httpCode = 0;
  int sp1 = statusLine.indexOf(' ');
  if (sp1 > 0) {
    httpCode = statusLine.substring(sp1 + 1).toInt();
  }

  if (httpCode >= 200 && httpCode < 300) {
    outStatusCode = "OK";
    outMessage = isOpenAi ? "Cle OpenAI validee et service disponible." : "Cle Gemini validee et service disponible.";
  } else if (httpCode == 400 || httpCode == 401 || httpCode == 403) {
    outStatusCode = "AUTH_REJECTED";
    outMessage = "Cle API refusee par le fournisseur. Verifie la cle saisie.";
  } else if (httpCode == 429) {
    outStatusCode = "QUOTA_EXCEEDED";
    outMessage = "Quota du service IA epuise ou facturation non activee.";
  } else {
    outStatusCode = "NETWORK_ERROR";
    outMessage = "Service IA inaccessible pour le moment.";
  }
  return httpCode;
}

void SetupManager::providerTestTask(void* param) {
  ProviderTestJob* job = static_cast<ProviderTestJob*>(param);
  SetupManager* self = job->self;

  String statusCode;
  String message;
  int httpCode = performProviderHttpsCheck(job->provider, job->apiKey, statusCode, message);

  self->providerTestResult_.provider = job->provider;
  self->providerTestResult_.ok = (statusCode == "OK");
  self->providerTestResult_.saved = false;
  self->providerTestResult_.statusCode = statusCode;
  self->providerTestResult_.message = message;
  self->providerTestResult_.httpStatus = httpCode;
  self->providerTestResult_.apiKeyToSave = (job->saveOnSuccess && statusCode == "OK") ? job->apiKey : "";
  self->providerTestResult_.completed = true;
  self->providerTestPendingResult_ = true;
  self->providerTestRunning_ = false;

  // Effacer la copie mémoire de la clé dans la tâche
  job->apiKey = "";
  delete job;
  vTaskDelete(nullptr);
}

bool SetupManager::startProviderTest(const String& provider,
                                     const String& apiKey,
                                     bool saveOnSuccess,
                                     String& outErrorCode,
                                     String& outErrorMessage) {
  if (wifiTestInProgress_ || providerTestRunning_) {
    outErrorCode = "BUSY";
    outErrorMessage = "Une verification est deja en cours.";
    return false;
  }

  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Service IA non reconnu (gemini ou openai attendu).";
    return false;
  }

  String effectiveKey = apiKey;
  effectiveKey.trim();
  if (effectiveKey.isEmpty()) {
    if (!saveOnSuccess && creds_ && creds_->hasKeyForProvider(canonical)) {
      effectiveKey = creds_->getKeyForProvider(canonical);
    } else {
      outErrorCode = "EMPTY_API_KEY";
      outErrorMessage = "Saisis une cle API pour effectuer la verification.";
      return false;
    }
  } else {
    if (!CredentialsManager::validateApiKey(canonical, effectiveKey, outErrorCode, outErrorMessage)) {
      return false;
    }
  }

  if (saveOnSuccess && !isUsbConfigAuthorized()) {
    requestPhysicalAuthorization("Enregistrement de la cle API " + canonical);
    outErrorCode = "AUTH_REQUIRED";
    outErrorMessage = "Touche Autoriser sur l'ecran du CoreS3 pour confirmer l'enregistrement de la cle.";
    return false;
  }

  if (WiFi.status() != WL_CONNECTED) {
    outErrorCode = "WIFI_DISCONNECTED";
    outErrorMessage = "Connecte d'abord le CoreS3 au Wi-Fi avant de verifier la cle API.";
    return false;
  }

  ProviderTestJob* job = new ProviderTestJob();
  job->self = this;
  job->provider = canonical;
  job->apiKey = effectiveKey;
  job->saveOnSuccess = saveOnSuccess;

  providerTestRunning_ = true;
  providerTestPendingResult_ = false;
  uiInfoLine_ = "Verification du service IA...";

  BaseType_t created = xTaskCreatePinnedToCore(
      providerTestTask, "vk_prov_test", 8192, job, 1, nullptr, 0);
  if (created != pdPASS) {
    providerTestRunning_ = false;
    delete job;
    outErrorCode = "INTERNAL_ERROR";
    outErrorMessage = "Impossible de demarrer la verification du service IA.";
    return false;
  }

  return true;
}

void SetupManager::pollProviderTest() {
  if (!providerTestPendingResult_) return;
  providerTestPendingResult_ = false;

  ProviderTestResult res = providerTestResult_;
  providerTestResult_.apiKeyToSave = "";

  if (res.ok && !res.apiKeyToSave.isEmpty() && creds_) {
    String errCode, errMsg;
    if (creds_->saveProviderKey(res.provider, res.apiKeyToSave, errCode, errMsg)) {
      res.saved = true;
      if (events_.onCredentialsChanged) events_.onCredentialsChanged();
      if (creds_->isMinimallyConfigured()) {
        transientState_ = SetupUiState::DONE;
        transientUntilMs_ = millis() + kSetupDoneDisplayMs;
        uiInfoLine_ = "Configuration terminee !";
      }
    } else {
      res.ok = false;
      res.statusCode = errCode;
      res.message = errMsg;
    }
  }

  res.apiKeyToSave = "";

  emitEvent("provider_test_result", [res](JsonObject d) {
    d["ok"] = res.ok;
    d["provider"] = res.provider;
    d["saved"] = res.saved;
    d["code"] = res.statusCode;
    d["httpStatus"] = res.httpStatus;
    d["message"] = res.message;
  });
}

void SetupManager::scheduleRestart(uint32_t delayMs) {
  restartScheduled_ = true;
  restartAtMs_ = millis() + delayMs;
}

void SetupManager::update() {
  if (restartScheduled_ && static_cast<int32_t>(millis() - restartAtMs_) >= 0) {
    restartScheduled_ = false;
    ESP.restart();
    return;
  }

  pollWifiScan();
  pollWifiTest();
  pollProviderTest();
  pollWifiAutoReconnect();
}

void SetupManager::writeSetupStatusJson(JsonObject obj) const {
  obj["setupRequired"] = isSetupRequired();
  obj["setupCompleted"] = creds_ ? creds_->isSetupCompleted() : false;
  obj["setupState"] = getUiStateCode();
  obj["usbConfigAuthorized"] = isUsbConfigAuthorized();
  obj["authPending"] = authPending_;
  obj["authRemainingMs"] = getAuthRemainingMs();
  obj["wifiConfigured"] = creds_ ? creds_->isWifiConfigured() : false;
  obj["wifiSsid"] = (creds_ && creds_->isWifiConfigured()) ? creds_->getWifiSsid() : "";
  obj["wifiConnected"] = (WiFi.status() == WL_CONNECTED);
  obj["geminiKeyAvailable"] = creds_ ? creds_->hasGeminiKey() : false;
  obj["openaiKeyAvailable"] = creds_ ? creds_->hasOpenAiKey() : false;
  obj["credentialsFormatVersion"] = creds_ ? creds_->getStorageVersion() : 1;
}

void SetupManager::emitEvent(const char* name, std::function<void(JsonObject)> fillData) {
  if (events_.onEmitEvent) {
    events_.onEmitEvent(name, std::move(fillData));
  }
}

}  // namespace vkstudio
