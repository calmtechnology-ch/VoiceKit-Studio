#include "VoiceController.h"
#include <M5Unified.h>
#include <WiFi.h>
#include "ProfileManager.h"
#include "Version.h"

namespace vkstudio {

namespace {

constexpr const char* kGeminiModel = VOICEKIT_DEFAULT_MODEL;
constexpr const char* kOpenAiModel = "gpt-realtime-2.1-mini";

struct VoiceCatalogItem {
  const char* id;
  const char* gender;
  const char* description;
};

constexpr VoiceCatalogItem kGeminiCatalog[] = {
    {"Aoede", "feminine", "Voix feminine fluide et expressive"},
    {"Kore", "feminine", "Voix feminine claire et chaleureuse"},
    {"Leda", "feminine", "Voix feminine douce et posee"},
    {"Autonoe", "feminine", "Voix feminine lumineuse et naturelle"},
    {"Puck", "masculine", "Voix masculine vive et dynamique"},
    {"Charon", "masculine", "Voix masculine grave et assuree"},
    {"Fenrir", "masculine", "Voix masculine profonde et directe"},
    {"Orus", "masculine", "Voix masculine calme et structuree"},
    {"Zephyr", "neutral", "Voix neutre legere et equilibree"},
    {"Umbriel", "neutral", "Voix neutre posee et sobre"}};

constexpr VoiceCatalogItem kOpenAiCatalog[] = {
    {"alloy", "neutral", "Voix neutre polyvalente et equilibree"},
    {"ash", "masculine", "Voix masculine chaleureuse et claire"},
    {"ballad", "neutral", "Voix neutre melodieuse et expressive"},
    {"coral", "feminine", "Voix feminine naturelle et engageante"},
    {"echo", "masculine", "Voix masculine douce et calme"},
    {"sage", "feminine", "Voix feminine posee et pedagogique"},
    {"shimmer", "feminine", "Voix feminine claire et lumineuse"},
    {"verse", "masculine", "Voix masculine dynamique et expressive"},
    {"marin", "feminine", "Voix feminine naturelle et moderne"},
    {"cedar", "masculine", "Voix masculine stable et chaleureuse"}};

struct LanguageCatalogItem {
  const char* code;
  const char* label;
};

constexpr LanguageCatalogItem kLanguageCatalog[] = {
    {"fr-FR", "Francais (France)"},
    {"fr-CH", "Francais (Suisse)"},
    {"en-US", "Anglais (Etats-Unis)"},
    {"en-GB", "Anglais (Royaume-Uni)"},
    {"de-DE", "Allemand"},
    {"it-IT", "Italien"},
    {"es-ES", "Espagnol"}};

}  // namespace

VoiceController::VoiceController()
    : interactionCfg_(), interaction_(voice_, interactionCfg_) {}

bool VoiceController::isRealSecret(const String& value, const char* placeholderPrefix) {
  String s = value;
  s.trim();
  if (s.isEmpty()) return false;
  if (placeholderPrefix && s.startsWith(placeholderPrefix)) return false;
  return true;
}

VoiceProviderType VoiceController::toProviderType(const String& provider) {
  return (provider == "openai") ? VoiceProviderType::OPENAI : VoiceProviderType::GEMINI;
}

VoiceProfile VoiceController::buildVoiceProfile(const StudioConfig& cfg) {
  VoiceProfile profile;
  profile.provider = toProviderType(cfg.provider);
  profile.language = cfg.language;
  profile.voiceId = cfg.voice;
  profile.style = stringToVoiceStyle(cfg.style);
  profile.tone = stringToVoiceTone(cfg.tone);
  profile.accent = cfg.accent;
  return profile;
}

VoiceInteractionConfig VoiceController::buildInteractionConfig(const StudioConfig& cfg) {
  VoiceInteractionConfig ic;
  ic.debounceMs = 120;
  ic.micTimeoutMs = cfg.mic.maxRecordDurationMs;
  ic.serverResponseTimeoutMs = 15000;
  ic.minCaptureDurationMs = cfg.mic.minCaptureDurationMs;
  ic.minSpeechDurationMs = cfg.mic.minSpeechDurationMs;
  ic.minConsecutiveSpeechMs = cfg.mic.minConsecutiveSpeechMs;
  ic.speechThresholdFloorRms = cfg.mic.speechThresholdFloorRms;
  return ic;
}

bool VoiceController::begin(const StudioConfig& initialConfig,
                            const String& wifiSsid,
                            const String& wifiPassword,
                            const String& geminiApiKey,
                            const String& openAiApiKey,
                            VoiceControllerEvents events) {
  events_ = std::move(events);
  currentConfig_ = initialConfig;

  wifiConfigured_ = isRealSecret(wifiSsid, "VOTRE_");
  hasGeminiKey_ = isRealSecret(geminiApiKey, "VOTRE_");
  hasOpenAiKey_ = isRealSecret(openAiApiKey, "VOTRE_");

  // Si le fournisseur choisi n'a pas de clé mais l'autre en a une, bascule proprement au démarrage
  if (!hasKeyForProvider(currentConfig_.provider)) {
    if (hasGeminiKey_) {
      currentConfig_.provider = "gemini";
      currentConfig_.voice = ProfileManager::defaultVoiceForProvider("gemini");
    } else if (hasOpenAiKey_) {
      currentConfig_.provider = "openai";
      currentConfig_.voice = ProfileManager::defaultVoiceForProvider("openai");
    }
  }

  interactionCfg_ = buildInteractionConfig(currentConfig_);
  interaction_.setConfig(interactionCfg_);
  interaction_.begin();

  interaction_.onStateChanged([this](VoiceInteractionState oldState, VoiceInteractionState newState) {
    (void)oldState;
    if (newState == VoiceInteractionState::LISTENING) {
      lastInfoLine_ = "Parlez maintenant...";
      emitEvent("capture_started", [](JsonObject d) { d["mode"] = "ptt"; });
    } else if (newState == VoiceInteractionState::PROCESSING) {
      lastInfoLine_ = "Traitement en cours...";
      emitEvent("capture_finished", [](JsonObject d) {
        d["accepted"] = true;
        d["reason"] = "OK";
      });
    } else if (newState == VoiceInteractionState::READY) {
      lastInfoLine_ = "Pret a ecouter";
    }
    emitStatusChanged();
  });

  interaction_.onSilenceDetected([this](const char* reason) {
    String r = reason ? String(reason) : String("SILENCE");
    lastInfoLine_ = "Silence rejete (" + r + ")";
    emitEvent("capture_finished", [r](JsonObject d) {
      d["accepted"] = false;
      d["reason"] = r;
    });
    emitStatusChanged();
  });

  interaction_.onCaptureValidated([this](const VoiceCaptureMetrics& m) {
    if (m.isValid) {
      lastInfoLine_ = "Parole validee (" + String(m.cumulativeSpeechMs) + " ms)";
    }
  });

  // Configuration VoiceKit v0.6.7.2
  VoiceKitConfig vcfg;
  vcfg.provider = toProviderType(currentConfig_.provider);
  vcfg.geminiApiKey = hasGeminiKey_ ? geminiApiKey : "";
  vcfg.openAiApiKey = hasOpenAiKey_ ? openAiApiKey : "";
  vcfg.apiKey = (vcfg.provider == VoiceProviderType::OPENAI) ? vcfg.openAiApiKey : vcfg.geminiApiKey;
  vcfg.model = (vcfg.provider == VoiceProviderType::OPENAI) ? kOpenAiModel : kGeminiModel;
  vcfg.voice = currentConfig_.voice;
  vcfg.language = currentConfig_.language;
  vcfg.style = stringToVoiceStyle(currentConfig_.style);
  vcfg.tone = stringToVoiceTone(currentConfig_.tone);
  vcfg.accent = currentConfig_.accent;
  vcfg.volume = currentConfig_.muted ? 0 : currentConfig_.volume;
  vcfg.restoreSavedProfileOnBoot = false;  // Géré exclusivement par ConfigManager
  vcfg.enableConversation = true;
  vcfg.queuePolicy = QueuePolicy::REJECT_IF_BUSY;

  // Wi-Fi géré par VoiceKit avec enableFastConnect=false pour éviter toute écriture NVS automatique
  vcfg.wifiMode = WiFiMode::MANAGED_WIFI;
  vcfg.wifiSSID = wifiConfigured_ ? wifiSsid : "";
  vcfg.wifiPassword = wifiConfigured_ ? wifiPassword : "";
  vcfg.enableFastConnect = false;

  bootConversationPrompt_ = ProfileManager::buildEffectiveSystemPrompt(currentConfig_);
  vcfg.conversationInstruction = bootConversationPrompt_;
  vcfg.systemInstruction = VOICEKIT_DEFAULT_TTS_INSTRUCTION;

  // Relais des callbacks VoxCoreVoice -> VoiceInteractionController + événements protocole
  voice_.onAudioChunk([this](const int16_t* samples, size_t count, uint32_t rms) {
    lastAudioRms_ = rms;
    interaction_.processAudioChunk(samples, count, rms);
  });

  voice_.onReady([this]() {
    reconnectPending_ = false;
    hasRollbackConfig_ = false;
    lastError_ = "";
    lastInfoLine_ = "Session IA connectee";
    interaction_.notifyReady();
    emitEvent("session_changed", [this](JsonObject d) {
      d["provider"] = currentConfig_.provider;
      d["model"] = getActiveModel();
      d["sessionState"] = getSessionStateString();
      d["ready"] = true;
    });
    emitStatusChanged();
  });

  voice_.onStateChanged([this](VoiceState st) {
    interaction_.notifyVoiceStateChanged(st);
    emitEvent("session_changed", [this](JsonObject d) {
      d["provider"] = currentConfig_.provider;
      d["model"] = getActiveModel();
      d["sessionState"] = getSessionStateString();
      d["ready"] = voice_.isReady();
    });
    emitStatusChanged();
  });

  voice_.onListeningStarted([this]() {
    interaction_.notifyListeningStarted();
  });

  voice_.onListeningFinished([this]() {
    interaction_.notifyListeningFinished();
  });

  voice_.onSpeechStarted([this]() {
    lastInfoLine_ = "Reponse vocale en cours...";
    interaction_.notifySpeechStarted();
    int32_t lat = voice_.getLatencyMetrics().getResponseLatencyMs();
    if (lat >= 0 && events_.onLatencyRecorded) {
      events_.onLatencyRecorded(lat);
    }
    emitEvent("audio_started", [lat](JsonObject d) {
      d["latencyMs"] = lat;
    });
    emitStatusChanged();
  });

  voice_.onSpeechFinished([this]() {
    lastInfoLine_ = "Pret a ecouter";
    interaction_.notifySpeechFinished();
    emitEvent("audio_finished", [](JsonObject d) {
      d["ok"] = true;
    });
    emitStatusChanged();
  });

  voice_.onProfileApplied([this](const VoiceProfile& p) {
    reconnectPending_ = false;
    hasRollbackConfig_ = false;
    currentConfig_.provider = voiceProviderTypeToString(p.provider);
    currentConfig_.voice = p.voiceId;
    currentConfig_.language = p.language;
    currentConfig_.style = voiceStyleToString(p.style);
    currentConfig_.tone = voiceToneToString(p.tone);
    currentConfig_.accent = p.accent;
    lastInfoLine_ = "Profil vocal applique (" + currentConfig_.voice + ")";
    emitEvent("config_applied", [this](JsonObject d) {
      d["provider"] = currentConfig_.provider;
      d["voice"] = currentConfig_.voice;
      d["language"] = currentConfig_.language;
      d["confirmed"] = true;
    });
    emitStatusChanged();
  });

  voice_.onProfileError([this](const String& err) {
    reconnectPending_ = false;
    lastError_ = err;
    lastInfoLine_ = "Erreur profil : " + err;
    if (events_.onErrorRecorded) events_.onErrorRecorded(err);
    emitEvent("error", [err](JsonObject d) {
      d["code"] = "PROFILE_APPLY_FAILED";
      d["message"] = err;
    });
    emitStatusChanged();
  });

  voice_.onError([this](const String& err) {
    lastError_ = err;
    lastInfoLine_ = "Erreur : " + err;
    if (events_.onErrorRecorded) events_.onErrorRecorded(err);
    interaction_.notifyError(err);
    emitEvent("error", [err](JsonObject d) {
      d["code"] = "VOICE_ERROR";
      d["message"] = err;
    });
    emitStatusChanged();
  });

  if (!wifiConfigured_) {
    lastInfoLine_ = "Wi-Fi non configure (secrets.h)";
  } else if (!hasKeyForProvider(currentConfig_.provider)) {
    lastInfoLine_ = "Cle API manquante pour " + currentConfig_.provider;
  } else {
    lastInfoLine_ = "Connexion Wi-Fi et IA...";
  }

  initialized_ = voice_.begin(vcfg);
  if (!initialized_) {
    lastError_ = voice_.getLastError();
    lastInfoLine_ = "Erreur init VoiceKit";
    if (events_.onErrorRecorded) events_.onErrorRecorded(lastError_);
  }

  return initialized_;
}

void VoiceController::update(Diagnostics& diagnostics) {
  if (!initialized_) return;

  uint32_t t0 = micros();
  voice_.update();
  uint32_t elapsedUs = micros() - t0;
  diagnostics.recordVoiceUpdateDurationUs(elapsedUs);

  interaction_.update(millis());

  // Surveillance changement d'état Wi-Fi
  bool wifiNow = isWifiConnected();
  if (wifiNow != lastWifiConnected_) {
    lastWifiConnected_ = wifiNow;
    emitEvent("wifi_changed", [this, wifiNow](JsonObject d) {
      d["connected"] = wifiNow;
      d["rssiDbm"] = wifiNow ? getWifiRssi() : 0;
    });
    emitStatusChanged();
  }

  // Surveillance timeout reconnexion changement de fournisseur / profil
  if (reconnectPending_ && (millis() - reconnectStartedMs_) > kReconnectTimeoutMs) {
    reconnectPending_ = false;
    voice_.stop();
    lastError_ = "Delai de reconnexion depasse (15 s).";
    lastInfoLine_ = "Timeout reconnexion IA";
    if (events_.onErrorRecorded) events_.onErrorRecorded(lastError_);
    emitEvent("error", [this](JsonObject d) {
      d["code"] = "RECONNECT_TIMEOUT";
      d["message"] = lastError_;
    });

    // Tentative de retour propre au fournisseur précédent si disponible
    if (hasRollbackConfig_ && hasKeyForProvider(rollbackConfig_.provider)) {
      VoiceProfile prevProfile = buildVoiceProfile(rollbackConfig_);
      hasRollbackConfig_ = false;
      currentConfig_ = rollbackConfig_;
      voice_.applyVoiceProfile(prevProfile, true);
    }
    emitStatusChanged();
  }
}

bool VoiceController::applyConfig(const StudioConfig& prevConfig,
                                  const StudioConfig& nextConfig,
                                  bool& outAsyncReconnect,
                                  bool& outPromptNeedsReboot,
                                  String& outErrorCode,
                                  String& outErrorMessage) {
  outAsyncReconnect = false;
  outPromptNeedsReboot = false;

  if (!initialized_) {
    outErrorCode = "NOT_INITIALIZED";
    outErrorMessage = "Moteur VoiceKit non initialise.";
    return false;
  }

  const bool providerChanged = (nextConfig.provider != prevConfig.provider);
  const bool voiceChanged = (nextConfig.voice != prevConfig.voice);
  const bool langChanged = (nextConfig.language != prevConfig.language);
  const bool styleChanged = (nextConfig.style != prevConfig.style);
  const bool toneChanged = (nextConfig.tone != prevConfig.tone);
  const bool accentChanged = (nextConfig.accent != prevConfig.accent);
  const bool profileChanged =
      providerChanged || voiceChanged || langChanged || styleChanged || toneChanged || accentChanged;

  if (providerChanged && !hasKeyForProvider(nextConfig.provider)) {
    outErrorCode = "MISSING_API_KEY";
    outErrorMessage = "Aucune cle API configuree dans secrets.h pour " + nextConfig.provider + ".";
    return false;
  }

  // 1. Volume / Muet : application immédiate sans reconnexion
  if (nextConfig.volume != prevConfig.volume || nextConfig.muted != prevConfig.muted) {
    voice_.setVolume(nextConfig.muted ? 0 : nextConfig.volume);
  }

  // 2. Seuils microphone / VAD : application immédiate sur VoiceInteractionController
  interactionCfg_ = buildInteractionConfig(nextConfig);
  interaction_.setConfig(interactionCfg_);

  // 3. Instructions système : mise à jour immédiate de systemInstruction,
  // et signalement transparent de la limite VoiceKit v0.6.7.2 pour conversationInstruction
  String newEffectivePrompt = ProfileManager::buildEffectiveSystemPrompt(nextConfig);
  if (newEffectivePrompt != bootConversationPrompt_) {
    voice_.setSystemInstruction(newEffectivePrompt);
    outPromptNeedsReboot = true;
  }

  // 4. Changement de fournisseur ou profil vocal
  if (profileChanged) {
    // Arrêt propre préalable si une interaction ou lecture est en cours
    if (isBusy()) {
      triggerStop();
    }
    if (voice_.isConnecting()) {
      outErrorCode = "BUSY";
      outErrorMessage = "Connexion IA deja en cours, reessayez dans un instant.";
      return false;
    }

    rollbackConfig_ = prevConfig;
    hasRollbackConfig_ = true;

    VoiceProfile targetProfile = buildVoiceProfile(nextConfig);
    if (!voice_.applyVoiceProfile(targetProfile, isWifiConnected())) {
      hasRollbackConfig_ = false;
      outErrorCode = "VOICE_ERROR";
      outErrorMessage = voice_.getLastError().isEmpty()
                            ? "Impossible d'appliquer le profil vocal."
                            : voice_.getLastError();
      return false;
    }

    reconnectPending_ = isWifiConnected();
    reconnectStartedMs_ = millis();
    outAsyncReconnect = true;
    lastInfoLine_ = providerChanged ? ("Bascule vers " + nextConfig.provider + "...")
                                    : ("Mise a jour voix " + nextConfig.voice + "...");
  }

  currentConfig_ = nextConfig;
  emitStatusChanged();
  return true;
}

bool VoiceController::testVoice(const String& text,
                                String& outErrorCode,
                                String& outErrorMessage) {
  if (!initialized_) {
    outErrorCode = "NOT_INITIALIZED";
    outErrorMessage = "Moteur vocal non initialise.";
    return false;
  }
  String trimmed = text;
  trimmed.trim();
  if (trimmed.isEmpty()) {
    outErrorCode = "EMPTY_TEXT";
    outErrorMessage = "Le texte a prononcer est vide.";
    return false;
  }
  if (!isWifiConnected()) {
    outErrorCode = "WIFI_DISCONNECTED";
    outErrorMessage = "Wi-Fi non connecte : impossible de tester la voix.";
    return false;
  }
  if (!hasKeyForProvider(currentConfig_.provider)) {
    outErrorCode = "MISSING_API_KEY";
    outErrorMessage = "Cle API manquante pour le fournisseur actif.";
    return false;
  }
  if (isBusy()) {
    triggerStop();
  }
  if (!voice_.say(trimmed)) {
    outErrorCode = "VOICE_ERROR";
    outErrorMessage = voice_.getLastError().isEmpty()
                          ? "Le moteur vocal n'a pas pu prononcer la phrase."
                          : voice_.getLastError();
    return false;
  }
  lastInfoLine_ = "Test vocal en cours...";
  emitStatusChanged();
  return true;
}

bool VoiceController::testTone(String& outErrorCode, String& outErrorMessage) {
  if (isBusy() || isSpeaking()) {
    outErrorCode = "BUSY";
    outErrorMessage = "Audio occupe, arretez la lecture avant le test sonore.";
    return false;
  }
  uint8_t prevVol = M5.Speaker.getVolume();
  uint8_t scaled = currentConfig_.muted ? 0 : static_cast<uint8_t>((currentConfig_.volume * 255 + 50) / 100);
  M5.Speaker.setVolume(scaled);
  M5.Speaker.tone(880, 180);
  M5.Speaker.setVolume(prevVol > 0 ? prevVol : scaled);
  lastInfoLine_ = "Test sonore haut-parleur";
  return true;
}

bool VoiceController::startCapture(String& outErrorCode, String& outErrorMessage) {
  if (!isWifiConnected()) {
    outErrorCode = "WIFI_DISCONNECTED";
    outErrorMessage = "Wi-Fi deconnecte : capture impossible.";
    return false;
  }
  if (interaction_.isListening()) {
    outErrorCode = "BUSY";
    outErrorMessage = "Capture microphone deja en cours.";
    return false;
  }
  if (!interaction_.isReady()) {
    outErrorCode = "BUSY";
    outErrorMessage = "Assistant non pret pour une nouvelle capture.";
    return false;
  }
  interaction_.onTalkClick();
  return true;
}

bool VoiceController::finishCapture(String& outErrorCode, String& outErrorMessage) {
  if (!interaction_.isListening()) {
    outErrorCode = "INVALID_STATE";
    outErrorMessage = "Aucune capture microphone en cours.";
    return false;
  }
  interaction_.onTalkClick();
  return true;
}

void VoiceController::triggerStop() {
  reconnectPending_ = false;
  interaction_.triggerStop();
  voice_.stop();
  lastInfoLine_ = "Arret demande (STOP)";
  emitStatusChanged();
}

void VoiceController::onDisplayMainButton() {
  if (!isWifiConnected()) {
    lastInfoLine_ = "Wi-Fi hors ligne";
    return;
  }
  interaction_.onTalkClick();
}

bool VoiceController::isWifiConnected() const {
  return WiFi.status() == WL_CONNECTED;
}

int32_t VoiceController::getWifiRssi() const {
  return isWifiConnected() ? WiFi.RSSI() : 0;
}

bool VoiceController::hasKeyForProvider(const String& provider) const {
  if (provider == "openai") return hasOpenAiKey_;
  if (provider == "gemini") return hasGeminiKey_;
  return false;
}

bool VoiceController::isBusy() const {
  return voice_.isBusy() || interaction_.isListening();
}

String VoiceController::getActiveModel() const {
  return (currentConfig_.provider == "openai") ? String(kOpenAiModel) : String(kGeminiModel);
}

String VoiceController::getSessionStateString() const {
  return String(voiceStateToString(voice_.getState()));
}

const char* VoiceController::getInteractionStateString() const {
  return voiceInteractionStateToString(interaction_.getState());
}

DisplayState VoiceController::getDisplayState() const {
  if (!initialized_) return DisplayState::BOOTING;
  if (!wifiConfigured_) return DisplayState::OFFLINE;
  if (!isWifiConnected()) return DisplayState::WIFI_CONNECTING;

  VoiceInteractionState ist = interaction_.getState();
  if (ist == VoiceInteractionState::LISTENING || ist == VoiceInteractionState::STARTING) {
    return DisplayState::LISTENING;
  }
  if (ist == VoiceInteractionState::PROCESSING || ist == VoiceInteractionState::STOPPING_CAPTURE) {
    return DisplayState::PROCESSING;
  }
  if (ist == VoiceInteractionState::SPEAKING || voice_.isSpeaking()) {
    return DisplayState::SPEAKING;
  }

  VoiceState vst = voice_.getState();
  if (vst == VoiceState::CONNECTING_WIFI) return DisplayState::WIFI_CONNECTING;
  if (vst == VoiceState::CONNECTING_SERVICE || reconnectPending_) return DisplayState::AI_CONNECTING;
  if (vst == VoiceState::ERROR_STATE) return DisplayState::ERROR;
  if (vst == VoiceState::READY || ist == VoiceInteractionState::READY) return DisplayState::READY;
  if (vst == VoiceState::DISCONNECTED || vst == VoiceState::UNINITIALIZED) return DisplayState::OFFLINE;
  return DisplayState::READY;
}

DisplayViewModel VoiceController::buildDisplayViewModel(const StudioConfig& cfg) const {
  DisplayViewModel vm;
  vm.assistantName = cfg.assistantName;
  vm.provider = cfg.provider;
  vm.voice = cfg.voice;
  vm.volume = cfg.volume;
  vm.muted = cfg.muted;
  vm.wifiConnected = isWifiConnected();
  vm.wifiRssi = getWifiRssi();
  vm.sessionLabel = voice_.isReady() ? "Connectee" : getSessionStateString();
  vm.infoLine = lastInfoLine_;
  vm.state = getDisplayState();
  return vm;
}

VoiceRuntimeSnapshot VoiceController::buildRuntimeSnapshot() const {
  VoiceRuntimeSnapshot snap;
  snap.wifiConfigured = wifiConfigured_;
  snap.wifiConnected = isWifiConnected();
  snap.wifiRssi = getWifiRssi();
  snap.provider = currentConfig_.provider;
  snap.model = getActiveModel();
  snap.sessionState = getSessionStateString();
  const ConnectionMetrics& cm = voice_.getConnectionMetrics();
  snap.reconnectCount = cm.wifiReconnects + cm.geminiReconnects;
  snap.lastResponseLatencyMs = voice_.getLatencyMetrics().getResponseLatencyMs();
  return snap;
}

void VoiceController::writeCapabilitiesJson(JsonObject obj) const {
  obj["firmware"] = kFirmwareName;
  obj["version"] = kFirmwareVersion;
  obj["voiceKitVersion"] = kVoiceKitExpectedVersion;
  obj["board"] = kBoardName;
  obj["maxSystemPromptLength"] = kMaxSystemPromptLength;
  obj["maxSerialLineLength"] = kMaxSerialLineLength;
  obj["supportsSpeakingRate"] = false;
  obj["supportsHardwareMicGain"] = false;
  obj["conversationPromptRequiresReboot"] = true;

  JsonObject secrets = obj["secrets"].to<JsonObject>();
  secrets["wifiConfigured"] = wifiConfigured_;
  secrets["geminiKeyAvailable"] = hasGeminiKey_;
  secrets["openaiKeyAvailable"] = hasOpenAiKey_;

  JsonObject providers = obj["providers"].to<JsonObject>();
  JsonObject gem = providers["gemini"].to<JsonObject>();
  gem["label"] = "Google Gemini Live";
  gem["model"] = kGeminiModel;
  gem["available"] = hasGeminiKey_;

  JsonObject oai = providers["openai"].to<JsonObject>();
  oai["label"] = "OpenAI Realtime";
  oai["model"] = kOpenAiModel;
  oai["available"] = hasOpenAiKey_;

  JsonArray modes = obj["interactionModes"].to<JsonArray>();
  modes.add("ptt");
}

void VoiceController::writeStatusJson(JsonObject obj, const StudioConfig& cfg) const {
  DisplayState dst = getDisplayState();
  obj["state"] = DisplayUI::displayStateToCode(dst);
  obj["stateLabel"] = DisplayUI::displayStateToFrench(dst);
  obj["sessionState"] = getSessionStateString();
  obj["interactionState"] = getInteractionStateString();
  obj["assistantName"] = cfg.assistantName;
  obj["profileName"] = cfg.profileName;
  obj["provider"] = cfg.provider;
  obj["model"] = getActiveModel();
  obj["voice"] = cfg.voice;
  obj["language"] = cfg.language;
  obj["volume"] = cfg.volume;
  obj["muted"] = cfg.muted;
  obj["wifiConfigured"] = wifiConfigured_;
  obj["wifiConnected"] = isWifiConnected();
  obj["rssiDbm"] = getWifiRssi();
  obj["geminiKeyAvailable"] = hasGeminiKey_;
  obj["openaiKeyAvailable"] = hasOpenAiKey_;
  obj["micActive"] = isListening();
  obj["audioPlaying"] = isSpeaking();
  obj["micLevelRms"] = getMicAudioLevel();
  obj["micClipping"] = isMicClipping();
  obj["infoLine"] = lastInfoLine_;
  obj["lastError"] = lastError_;
}

void VoiceController::writeVoicesJson(JsonObject obj, const String& providerFilter) const {
  JsonArray langs = obj["languages"].to<JsonArray>();
  for (const auto& l : kLanguageCatalog) {
    JsonObject lo = langs.add<JsonObject>();
    lo["code"] = l.code;
    lo["label"] = l.label;
  }

  JsonObject voicesByProvider = obj["voices"].to<JsonObject>();
  if (providerFilter.isEmpty() || providerFilter == "gemini") {
    JsonArray arr = voicesByProvider["gemini"].to<JsonArray>();
    for (const auto& v : kGeminiCatalog) {
      JsonObject vo = arr.add<JsonObject>();
      vo["id"] = v.id;
      vo["gender"] = v.gender;
      vo["description"] = v.description;
      vo["provider"] = "gemini";
    }
  }
  if (providerFilter.isEmpty() || providerFilter == "openai") {
    JsonArray arr = voicesByProvider["openai"].to<JsonArray>();
    for (const auto& v : kOpenAiCatalog) {
      JsonObject vo = arr.add<JsonObject>();
      vo["id"] = v.id;
      vo["gender"] = v.gender;
      vo["description"] = v.description;
      vo["provider"] = "openai";
    }
  }
}

void VoiceController::emitEvent(const char* name, std::function<void(JsonObject)> fillData) {
  if (events_.onEmitEvent) {
    events_.onEmitEvent(name, std::move(fillData));
  }
}

void VoiceController::emitStatusChanged() {
  emitEvent("status_changed", [this](JsonObject d) {
    writeStatusJson(d, currentConfig_);
  });
}

}  // namespace vkstudio
