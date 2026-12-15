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

bool VoiceController::toProviderType(const String& provider, VoiceProviderType& outType) {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    return false;
  }
  outType = (canonical == "openai") ? VoiceProviderType::OPENAI : VoiceProviderType::GEMINI;
  return true;
}

String VoiceController::providerTypeToCanonical(VoiceProviderType type) {
  String canonical;
  if (ProfileManager::normalizeProvider(voiceProviderTypeToString(type), canonical)) {
    return canonical;
  }
  return (type == VoiceProviderType::OPENAI) ? "openai" : "gemini";
}

VoiceProfile VoiceController::buildVoiceProfile(const StudioConfig& cfg) {
  VoiceProfile profile;
  VoiceProviderType ptype = VoiceProviderType::GEMINI;
  toProviderType(cfg.provider, ptype);
  profile.provider = ptype;

  String canonicalLang = cfg.language;
  ProfileManager::normalizeLanguage(cfg.language, canonicalLang);
  profile.language = canonicalLang.isEmpty() ? cfg.language : canonicalLang;

  profile.voiceId = cfg.voice;

  String canonicalStyle = cfg.style;
  ProfileManager::normalizeStyle(cfg.style, canonicalStyle);
  profile.style = stringToVoiceStyle(canonicalStyle.isEmpty() ? "natural" : canonicalStyle);

  String canonicalTone = cfg.tone;
  ProfileManager::normalizeTone(cfg.tone, canonicalTone);
  profile.tone = stringToVoiceTone(canonicalTone.isEmpty() ? "neutral" : canonicalTone);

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

  // Normalisation canonique stricte dès l'initialisation
  String normErrCode, normErrMsg;
  if (!ProfileManager::normalizeConfig(currentConfig_, normErrCode, normErrMsg)) {
    String canonicalProv;
    if (!ProfileManager::normalizeProvider(currentConfig_.provider, canonicalProv)) {
      currentConfig_.provider = "gemini";
      currentConfig_.voice = ProfileManager::defaultVoiceForProvider("gemini");
    } else {
      currentConfig_.provider = canonicalProv;
    }
    String canonicalVal;
    if (ProfileManager::normalizeLanguage(currentConfig_.language, canonicalVal)) {
      currentConfig_.language = canonicalVal;
    }
    if (ProfileManager::normalizeStyle(currentConfig_.style, canonicalVal)) {
      currentConfig_.style = canonicalVal;
    }
    if (ProfileManager::normalizeTone(currentConfig_.tone, canonicalVal)) {
      currentConfig_.tone = canonicalVal;
    }
  }

  wifiConfigured_ = isRealSecret(wifiSsid, "VOTRE_");
  wifiSsid_ = wifiConfigured_ ? wifiSsid : "";
  hasGeminiKey_ = isRealSecret(geminiApiKey, "VOTRE_");
  hasOpenAiKey_ = isRealSecret(openAiApiKey, "VOTRE_");

  // Si le fournisseur choisi n'a pas de clé mais l'autre en a une, bascule proprement au démarrage (RAM uniquement)
  if (!hasKeyForProvider(currentConfig_.provider)) {
    if (hasGeminiKey_) {
      currentConfig_.provider = "gemini";
      currentConfig_.voice = ProfileManager::defaultVoiceForProvider("gemini");
    } else if (hasOpenAiKey_) {
      currentConfig_.provider = "openai";
      currentConfig_.voice = ProfileManager::defaultVoiceForProvider("openai");
    }
  }

  // Synchroniser ConfigManager en RAM avec le fournisseur effectivement retenu (sans écriture NVS)
  notifyConfigSynced();

  interactionCfg_ = buildInteractionConfig(currentConfig_);
  interaction_.setConfig(interactionCfg_);
  interaction_.begin();

  interaction_.onStateChanged([this](VoiceInteractionState oldState, VoiceInteractionState newState) {
    (void)oldState;
    if (newState == VoiceInteractionState::LISTENING) {
      lastInfoLine_ = "Parlez puis touchez TERMINER";
      emitEvent("capture_started", [](JsonObject d) { d["mode"] = "ptt"; });
    } else if (newState == VoiceInteractionState::PROCESSING) {
      lastInfoLine_ = "Preparation de la reponse...";
      if (events_.onCaptureProcessing) {
        events_.onCaptureProcessing();
      }
      emitEvent("capture_finished", [](JsonObject d) {
        d["accepted"] = true;
        d["reason"] = "OK";
      });
    } else if (newState == VoiceInteractionState::READY) {
      lastInfoLine_ = "Touchez PARLER pour dialoguer";
    }
    emitStatusChanged();
  });

  interaction_.onSilenceDetected([this](const char* reason) {
    String r = reason ? String(reason) : String("SILENCE");
    lastInfoLine_ = "Aucune parole detectee";
    if (events_.onSilence) {
      events_.onSilence(r);
    }
    emitEvent("capture_finished", [r](JsonObject d) {
      d["accepted"] = false;
      d["reason"] = r;
    });
    emitStatusChanged();
  });

  interaction_.onCaptureValidated([this](const VoiceCaptureMetrics& m) {
    if (m.isValid) {
      lastInfoLine_ = "Traitement en cours...";
    }
  });

  // Configuration VoiceKit v0.6.7.2
  VoiceKitConfig vcfg;
  VoiceProviderType bootProvider = VoiceProviderType::GEMINI;
  toProviderType(currentConfig_.provider, bootProvider);
  vcfg.provider = bootProvider;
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

  // Wi-Fi géré par SetupManager (EXTERNAL_WIFI) pour permettre scan, test et changement à chaud
  vcfg.wifiMode = WiFiMode::EXTERNAL_WIFI;
  vcfg.wifiSSID = "";
  vcfg.wifiPassword = "";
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
    lastInfoLine_ = "Touchez PARLER pour dialoguer";
    interaction_.notifyReady();
    logDiagnosticState("onReady");
    emitEvent("session_changed", [this](JsonObject d) {
      d["provider"] = getEffectiveProvider();
      d["model"] = getActiveModel();
      d["sessionState"] = getSessionStateString();
      d["ready"] = true;
    });
    emitStatusChanged();
  });

  voice_.onStateChanged([this](VoiceState st) {
    interaction_.notifyVoiceStateChanged(st);
    emitEvent("session_changed", [this](JsonObject d) {
      d["provider"] = getEffectiveProvider();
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

  voice_.onTranscription([this](const String& text, bool isFinal) {
    if (events_.onTranscript) {
      events_.onTranscript(text, isFinal);
    }
  });

  voice_.onUserText([this](const String& text, bool isFinal) {
    if (events_.onTranscript) {
      events_.onTranscript(text, isFinal);
    }
  });

  voice_.onSpeechStarted([this]() {
    if (events_.shouldSuppressSpeech && events_.shouldSuppressSpeech()) {
      voice_.stop();
      return;
    }
    lastInfoLine_ = "Reponse vocale en cours";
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
    lastInfoLine_ = "Touchez PARLER pour dialoguer";
    interaction_.notifySpeechFinished();
    emitEvent("audio_finished", [](JsonObject d) {
      d["ok"] = true;
    });
    emitStatusChanged();
  });

  voice_.onProfileApplied([this](const VoiceProfile& p) {
    reconnectPending_ = false;
    hasRollbackConfig_ = false;
    currentConfig_.provider = providerTypeToCanonical(p.provider);
    currentConfig_.voice = p.voiceId;

    String canonicalVal;
    if (ProfileManager::normalizeLanguage(p.language, canonicalVal)) {
      currentConfig_.language = canonicalVal;
    }
    if (ProfileManager::normalizeStyle(voiceStyleToString(p.style), canonicalVal)) {
      currentConfig_.style = canonicalVal;
    }
    if (ProfileManager::normalizeTone(voiceToneToString(p.tone), canonicalVal)) {
      currentConfig_.tone = canonicalVal;
    }
    currentConfig_.accent = p.accent;
    notifyConfigSynced();
    logDiagnosticState("onProfileApplied");

    lastInfoLine_ = "Voix " + currentConfig_.voice + " prete";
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
    lastInfoLine_ = "Wi-Fi non configure";
  } else if (!hasKeyForProvider(currentConfig_.provider)) {
    lastInfoLine_ = "Cle API manquante";
  } else {
    lastInfoLine_ = "Connexion en cours...";
  }

  initialized_ = voice_.begin(vcfg);
  if (!initialized_) {
    lastError_ = voice_.getLastError();
    lastInfoLine_ = "Erreur init VoiceKit";
    if (events_.onErrorRecorded) events_.onErrorRecorded(lastError_);
  }

  logDiagnosticState("begin");
  return initialized_;
}

void VoiceController::update(Diagnostics& diagnostics) {
  // Restauration non bloquante du volume haut-parleur après un bip local (indépendant de VoiceKit)
  if (toneVolumeRestorePending_ && millis() >= toneEndMs_ && !M5.Speaker.isPlaying()) {
    M5.Speaker.setVolume(toneRestoreVolume_);
    toneVolumeRestorePending_ = false;
  }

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
    if (hasRollbackConfig_) {
      String canonicalRollbackProv;
      if (ProfileManager::normalizeProvider(rollbackConfig_.provider, canonicalRollbackProv)) {
        rollbackConfig_.provider = canonicalRollbackProv;
        if (hasKeyForProvider(rollbackConfig_.provider)) {
          VoiceProfile prevProfile = buildVoiceProfile(rollbackConfig_);
          hasRollbackConfig_ = false;
          currentConfig_ = rollbackConfig_;
          notifyConfigSynced();
          voice_.applyVoiceProfile(prevProfile, true);
          logDiagnosticState("rollback");
        }
      }
      hasRollbackConfig_ = false;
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
  (void)prevConfig;
  outAsyncReconnect = false;
  outPromptNeedsReboot = false;

  if (!initialized_) {
    outErrorCode = "NOT_INITIALIZED";
    outErrorMessage = "Moteur VoiceKit non initialise.";
    return false;
  }

  StudioConfig normalizedNext = nextConfig;
  if (!ProfileManager::normalizeConfig(normalizedNext, outErrorCode, outErrorMessage)) {
    return false;
  }

  VoiceProviderType targetProviderType = VoiceProviderType::GEMINI;
  if (!toProviderType(normalizedNext.provider, targetProviderType)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Fournisseur non supporte (gemini ou openai requis).";
    return false;
  }

  const bool providerChanged = (normalizedNext.provider != currentConfig_.provider);
  const bool voiceChanged = (normalizedNext.voice != currentConfig_.voice);
  const bool langChanged = (normalizedNext.language != currentConfig_.language);
  const bool styleChanged = (normalizedNext.style != currentConfig_.style);
  const bool toneChanged = (normalizedNext.tone != currentConfig_.tone);
  const bool accentChanged = (normalizedNext.accent != currentConfig_.accent);
  const bool profileChanged =
      providerChanged || voiceChanged || langChanged || styleChanged || toneChanged || accentChanged;

  if (providerChanged && !hasKeyForProvider(normalizedNext.provider)) {
    outErrorCode = "MISSING_API_KEY";
    outErrorMessage = "Aucune cle API configuree pour " + normalizedNext.provider + ".";
    return false;
  }

  // 1. Volume / Muet : application immédiate sans reconnexion ni modification du fournisseur/voix/modèle
  if (normalizedNext.volume != currentConfig_.volume || normalizedNext.muted != currentConfig_.muted) {
    toneVolumeRestorePending_ = false;
    voice_.setVolume(normalizedNext.muted ? 0 : normalizedNext.volume);
  }

  // 2. Seuils microphone / VAD : application immédiate sur VoiceInteractionController
  interactionCfg_ = buildInteractionConfig(normalizedNext);
  interaction_.setConfig(interactionCfg_);

  // 3. Instructions système : mise à jour immédiate de systemInstruction,
  // et signalement transparent de la limite VoiceKit v0.6.7.2 pour conversationInstruction
  String newEffectivePrompt = ProfileManager::buildEffectiveSystemPrompt(normalizedNext);
  if (newEffectivePrompt != bootConversationPrompt_) {
    voice_.setSystemInstruction(newEffectivePrompt);
    outPromptNeedsReboot = true;
  }

  // 4. Changement de fournisseur ou profil vocal
  if (profileChanged) {
    if (isReconnecting()) {
      outErrorCode = "BUSY";
      outErrorMessage = "Reconnexion IA deja en cours, reessayez dans un instant.";
      return false;
    }
    // Arrêt propre préalable si une interaction ou lecture est en cours
    if (isBusy()) {
      triggerStop();
    }

    rollbackConfig_ = currentConfig_;
    hasRollbackConfig_ = true;

    VoiceProfile targetProfile = buildVoiceProfile(normalizedNext);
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
    lastInfoLine_ = providerChanged ? ("Bascule vers " + normalizedNext.provider + "...")
                                    : ("Mise a jour voix " + normalizedNext.voice + "...");
  } else {
    // Préservation stricte du fournisseur, de la voix et du modèle lors d'un changement de volume ou micro
    normalizedNext.provider = currentConfig_.provider;
    normalizedNext.voice = currentConfig_.voice;
  }

  currentConfig_ = normalizedNext;
  notifyConfigSynced();
  logDiagnosticState("applyConfig");
  emitStatusChanged();
  return true;
}

bool VoiceController::testVoice(const String& text,
                                String& outErrorCode,
                                String& outErrorMessage) {
  Serial.println("[TTS] Demande de synthese");
  logDiagnosticState("testVoice");

  if (!initialized_) {
    outErrorCode = "NOT_INITIALIZED";
    outErrorMessage = "Moteur vocal non initialise.";
    Serial.println("[TTS] Resultat : ECHEC (NOT_INITIALIZED)");
    return false;
  }
  String trimmed = text;
  trimmed.trim();
  if (trimmed.isEmpty()) {
    outErrorCode = "EMPTY_TEXT";
    outErrorMessage = "Le texte a prononcer est vide.";
    Serial.println("[TTS] Resultat : ECHEC (EMPTY_TEXT)");
    return false;
  }
  if (!isWifiConnected()) {
    outErrorCode = "WIFI_DISCONNECTED";
    outErrorMessage = "Wi-Fi non connecte : impossible de tester la voix.";
    Serial.println("[TTS] Resultat : ECHEC (WIFI_DISCONNECTED)");
    return false;
  }
  if (isReconnecting()) {
    outErrorCode = "RECONNECTING";
    outErrorMessage = "Reconnexion de la session IA en cours, veuillez patienter.";
    Serial.println("[TTS] Resultat : ECHEC (RECONNECTING)");
    return false;
  }

  String effectiveProvider = getEffectiveProvider();
  if (effectiveProvider.isEmpty()) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Fournisseur actif inconnu ou invalide.";
    Serial.println("[TTS] Resultat : ECHEC (INVALID_PROVIDER)");
    return false;
  }
  if (!hasKeyForProvider(effectiveProvider)) {
    outErrorCode = "MISSING_API_KEY";
    outErrorMessage = "Cle API manquante pour le fournisseur actif (" + effectiveProvider + ").";
    Serial.println("[TTS] Resultat : ECHEC (MISSING_API_KEY)");
    return false;
  }

  if (isBusy()) {
    triggerStop();
  }

  if (!voice_.isReady()) {
    outErrorCode = "SESSION_NOT_READY";
    outErrorMessage = "Session IA non prete (" + getSessionStateString() + "). Reessayez dans un instant.";
    Serial.printf("[TTS] Resultat : ECHEC (SESSION_NOT_READY: %s)\n", getSessionStateString().c_str());
    return false;
  }

  if (!voice_.say(trimmed)) {
    outErrorCode = "VOICE_ERROR";
    outErrorMessage = voice_.getLastError().isEmpty()
                          ? "Le moteur vocal n'a pas pu prononcer la phrase."
                          : voice_.getLastError();
    Serial.printf("[TTS] Resultat : ECHEC (%s)\n", outErrorMessage.c_str());
    return false;
  }
  lastInfoLine_ = "Lecture en cours...";
  Serial.println("[TTS] Resultat : OK");
  emitStatusChanged();
  return true;
}

bool VoiceController::isTtsAvailable() const {
  if (!initialized_ || !isWifiConnected() || isReconnecting()) return false;
  String effectiveProvider = getEffectiveProvider();
  if (effectiveProvider.isEmpty() || !hasKeyForProvider(effectiveProvider)) return false;
  return voice_.isReady();
}

bool VoiceController::speakText(const String& text) {
  if (!isTtsAvailable()) return false;
  String trimmed = text;
  trimmed.trim();
  if (trimmed.isEmpty()) return false;
  if (isBusy()) {
    triggerStop();
  }
  return voice_.say(trimmed);
}

bool VoiceController::testTone(String& outErrorCode, String& outErrorMessage) {
  // Indépendant des clés API, du Wi-Fi et de la session IA
  if (initialized_ && (isBusy() || isSpeaking())) {
    outErrorCode = "BUSY";
    outErrorMessage = "Audio occupe, arretez la lecture avant le test sonore.";
    return false;
  }
  uint8_t prevVol = toneVolumeRestorePending_ ? toneRestoreVolume_ : M5.Speaker.getVolume();
  uint8_t scaled = currentConfig_.muted ? 0 : static_cast<uint8_t>((currentConfig_.volume * 255 + 50) / 100);
  M5.Speaker.setVolume(scaled);
  M5.Speaker.tone(880, 180);

  // Maintien du volume pendant toute la lecture du bip (restauration différée non bloquante dans update())
  toneRestoreVolume_ = prevVol;
  toneEndMs_ = millis() + 200;
  toneVolumeRestorePending_ = (prevVol != scaled);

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

void VoiceController::cancelCapture() {
  interaction_.triggerStop();
  voice_.cancelListening();
  lastInfoLine_ = "Capture annulee";
  emitStatusChanged();
}

void VoiceController::setTemporaryMicTimeoutMs(uint32_t ms) {
  VoiceInteractionConfig ic = interactionCfg_;
  ic.micTimeoutMs = ms;
  interaction_.setConfig(ic);
}

void VoiceController::restoreMicTimeoutMs() {
  interaction_.setConfig(interactionCfg_);
}

uint8_t VoiceController::adjustVolumeStep(int8_t deltaPercent) {
  int nextVol = static_cast<int>(currentConfig_.volume) + static_cast<int>(deltaPercent);
  if (nextVol < 0) nextVol = 0;
  if (nextVol > 100) nextVol = 100;
  currentConfig_.volume = static_cast<uint8_t>(nextVol);
  currentConfig_.muted = false;
  toneVolumeRestorePending_ = false;
  voice_.setVolume(currentConfig_.volume);
  notifyConfigSynced();
  emitStatusChanged();
  return currentConfig_.volume;
}

void VoiceController::triggerStop() {
  reconnectPending_ = false;
  interaction_.triggerStop();
  voice_.stop();
  lastInfoLine_ = "Lecture interrompue";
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

String VoiceController::getEffectiveProvider() const {
  if (initialized_) {
    return providerTypeToCanonical(voice_.getProviderType());
  }
  return ProfileManager::normalizeProviderOrEmpty(currentConfig_.provider);
}

bool VoiceController::isReconnecting() const {
  return reconnectPending_ ||
         (initialized_ && (voice_.isConnecting() || voice_.isProfileChangePending() || voice_.isSessionDisconnecting()));
}

bool VoiceController::hasKeyForProvider(const String& provider) const {
  String canonical;
  if (!ProfileManager::normalizeProvider(provider, canonical)) {
    return false;
  }
  if (canonical == "openai") return hasOpenAiKey_;
  if (canonical == "gemini") return hasGeminiKey_;
  return false;
}

bool VoiceController::isBusy() const {
  return voice_.isBusy() || interaction_.isListening();
}

String VoiceController::getActiveModel() const {
  return (getEffectiveProvider() == "openai") ? String(kOpenAiModel) : String(kGeminiModel);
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
  String effectiveProv = getEffectiveProvider();
  vm.provider = effectiveProv.isEmpty() ? ProfileManager::normalizeProviderOrEmpty(cfg.provider) : effectiveProv;
  vm.voice = cfg.voice;
  vm.volume = cfg.volume;
  vm.muted = cfg.muted;
  vm.wifiConnected = isWifiConnected();
  vm.wifiRssi = getWifiRssi();
  vm.infoLine = lastInfoLine_;
  vm.canRecoverError = initialized_ && wifiConfigured_ && isWifiConnected() && hasKeyForProvider(vm.provider);
  vm.state = getDisplayState();
  return vm;
}

VoiceRuntimeSnapshot VoiceController::buildRuntimeSnapshot() const {
  VoiceRuntimeSnapshot snap;
  snap.wifiConfigured = wifiConfigured_;
  snap.wifiConnected = isWifiConnected();
  snap.wifiRssi = getWifiRssi();
  snap.provider = getEffectiveProvider();
  snap.model = getActiveModel();
  snap.sessionState = getSessionStateString();
  const ConnectionMetrics& cm = voice_.getConnectionMetrics();
  snap.reconnectCount = cm.wifiReconnects + cm.geminiReconnects;
  snap.lastResponseLatencyMs = voice_.getLatencyMetrics().getResponseLatencyMs();
  return snap;
}

void VoiceController::updateCredentials(bool wifiConfigured,
                                        const String& wifiSsid,
                                        const String& geminiApiKey,
                                        const String& openAiApiKey) {
  wifiConfigured_ = wifiConfigured;
  wifiSsid_ = wifiConfigured ? wifiSsid : "";
  hasGeminiKey_ = isRealSecret(geminiApiKey, "VOTRE_");
  hasOpenAiKey_ = isRealSecret(openAiApiKey, "VOTRE_");

  if (initialized_) {
    voice_.setProviderApiKey(VoiceProviderType::GEMINI, hasGeminiKey_ ? geminiApiKey : "");
    voice_.setProviderApiKey(VoiceProviderType::OPENAI, hasOpenAiKey_ ? openAiApiKey : "");

    // Si le fournisseur courant n'a plus de clé mais l'autre en a une, basculer proprement en RAM
    if (!hasKeyForProvider(currentConfig_.provider)) {
      if (hasGeminiKey_) {
        currentConfig_.provider = "gemini";
        currentConfig_.voice = ProfileManager::defaultVoiceForProvider("gemini");
        notifyConfigSynced();
        voice_.applyVoiceProfile(buildVoiceProfile(currentConfig_), isWifiConnected());
      } else if (hasOpenAiKey_) {
        currentConfig_.provider = "openai";
        currentConfig_.voice = ProfileManager::defaultVoiceForProvider("openai");
        notifyConfigSynced();
        voice_.applyVoiceProfile(buildVoiceProfile(currentConfig_), isWifiConnected());
      } else {
        voice_.requestDisconnectSession();
      }
    } else if (isWifiConnected()) {
      voice_.resumeAutoReconnect();
    }
  }

  if (!wifiConfigured_) {
    lastInfoLine_ = "Wi-Fi non configure";
  } else if (!hasKeyForProvider(currentConfig_.provider)) {
    lastInfoLine_ = "Cle API manquante";
  } else {
    lastInfoLine_ = "Connexion en cours...";
  }

  logDiagnosticState("updateCredentials");
  emitStatusChanged();
}

void VoiceController::suspendSessionForSetup() {
  if (!initialized_) return;
  if (isBusy()) triggerStop();
  voice_.requestDisconnectSession();
}

void VoiceController::resumeSessionAfterSetup() {
  if (!initialized_) return;
  if (wifiConfigured_ && hasKeyForProvider(currentConfig_.provider)) {
    voice_.resumeAutoReconnect();
  }
}

void VoiceController::writeCapabilitiesJson(JsonObject obj) const {
  obj["firmware"] = kFirmwareName;
  obj["version"] = kFirmwareVersion;
  obj["voiceKitVersion"] = kVoiceKitExpectedVersion;
  obj["board"] = kBoardName;
  obj["buildVariant"] = kFirmwareBuildVariant;
  obj["maxSystemPromptLength"] = kMaxSystemPromptLength;
  obj["maxSerialLineLength"] = kMaxSerialLineLength;
  obj["supportsSpeakingRate"] = false;
  obj["supportsHardwareMicGain"] = false;
  obj["conversationPromptRequiresReboot"] = true;
  obj["supportsProvisioning"] = true;
  obj["supportsWifiScan"] = true;
  obj["supportsProviderTest"] = true;
  obj["supportsCredentialReset"] = true;
  obj["supportsApplications"] = true;
  obj["supportsInteractiveExamples"] = true;
  obj["supportsSttDemo"] = true;
  obj["supportsVoiceCommandsDemo"] = true;
  obj["supportsCancelCapture"] = true;
  obj["applicationEngineVersion"] = kApplicationEngineVersion;
  obj["maxApplicationBytes"] = kMaxApplicationJsonBytes;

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
  String effectiveProv = getEffectiveProvider();
  obj["provider"] = effectiveProv.isEmpty() ? ProfileManager::normalizeProviderOrEmpty(cfg.provider) : effectiveProv;
  obj["model"] = getActiveModel();
  obj["voice"] = cfg.voice;
  obj["language"] = cfg.language;
  obj["volume"] = cfg.volume;
  obj["muted"] = cfg.muted;
  obj["wifiConfigured"] = wifiConfigured_;
  obj["wifiSsid"] = wifiConfigured_ ? wifiSsid_ : "";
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
  obj["canRecoverError"] = initialized_ && wifiConfigured_ && isWifiConnected() && hasKeyForProvider(effectiveProv.isEmpty() ? ProfileManager::normalizeProviderOrEmpty(cfg.provider) : effectiveProv);
}

void VoiceController::writeVoicesJson(JsonObject obj, const String& providerFilter) const {
  JsonArray langs = obj["languages"].to<JsonArray>();
  for (const auto& l : kLanguageCatalog) {
    JsonObject lo = langs.add<JsonObject>();
    lo["code"] = l.code;
    lo["label"] = l.label;
  }

  String canonicalFilter;
  bool hasFilter = !providerFilter.isEmpty();
  if (hasFilter) {
    ProfileManager::normalizeProvider(providerFilter, canonicalFilter);
  }

  JsonObject voicesByProvider = obj["voices"].to<JsonObject>();
  if (!hasFilter || canonicalFilter == "gemini") {
    JsonArray arr = voicesByProvider["gemini"].to<JsonArray>();
    for (const auto& v : kGeminiCatalog) {
      JsonObject vo = arr.add<JsonObject>();
      vo["id"] = v.id;
      vo["gender"] = v.gender;
      vo["description"] = v.description;
      vo["provider"] = "gemini";
    }
  }
  if (!hasFilter || canonicalFilter == "openai") {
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

void VoiceController::notifyConfigSynced() {
  if (events_.onConfigSynced) {
    events_.onConfigSynced(currentConfig_);
  }
}

void VoiceController::logDiagnosticState(const char* context) const {
  // Traces structurées exploitables hors trames NDJSON, strictement sans aucune clé API
  String configProv = ProfileManager::normalizeProviderOrEmpty(currentConfig_.provider);
  String effectiveProv = getEffectiveProvider();
  Serial.printf("[CONFIG] Provider actif : %s (%s)\n",
                configProv.isEmpty() ? "INCONNU" : configProv.c_str(),
                context ? context : "-");
  Serial.printf("[VOICE] Provider effectif : %s\n",
                effectiveProv.isEmpty() ? "INCONNU" : effectiveProv.c_str());
  Serial.printf("[KEYS] Gemini disponible : %s\n", hasGeminiKey_ ? "oui" : "non");
  Serial.printf("[KEYS] OpenAI disponible : %s\n", hasOpenAiKey_ ? "oui" : "non");
  Serial.printf("[SESSION] Etat : %s (ready=%s, reconnecting=%s)\n",
                getSessionStateString().c_str(),
                (initialized_ && voice_.isReady()) ? "oui" : "non",
                isReconnecting() ? "oui" : "non");
}

}  // namespace vkstudio
