#include "ProfileManager.h"
#include "Version.h"

namespace vkstudio {

namespace {

constexpr const char* kGeminiVoices[] = {
    "Aoede", "Kore", "Leda", "Autonoe", "Puck",
    "Charon", "Fenrir", "Orus", "Zephyr", "Umbriel"};

constexpr const char* kOpenAiVoices[] = {
    "alloy", "ash", "ballad", "coral", "echo",
    "sage", "shimmer", "verse", "marin", "cedar"};

constexpr const char* kSupportedLanguages[] = {
    "fr-FR", "fr-CH", "en-US", "en-GB", "de-DE", "it-IT", "es-ES"};

String trimCopy(const String& value, size_t maxLen) {
  String out = value;
  out.trim();
  if (out.length() > maxLen) {
    out = out.substring(0, maxLen);
  }
  return out;
}

}  // namespace

StudioConfig ProfileManager::makeDefaultConfig() {
  return StudioConfig{};
}

bool ProfileManager::normalizeProvider(const String& raw, String& outCanonical) {
  String s = raw;
  s.trim();
  s.toLowerCase();
  if (s == "gemini") {
    outCanonical = "gemini";
    return true;
  }
  if (s == "openai") {
    outCanonical = "openai";
    return true;
  }
  outCanonical = "";
  return false;
}

String ProfileManager::normalizeProviderOrEmpty(const String& raw) {
  String canonical;
  if (normalizeProvider(raw, canonical)) {
    return canonical;
  }
  return "";
}

bool ProfileManager::normalizeLanguage(const String& raw, String& outCanonical) {
  String s = raw;
  s.trim();
  s.replace('_', '-');
  for (const char* lang : kSupportedLanguages) {
    if (s.equalsIgnoreCase(lang)) {
      outCanonical = lang;
      return true;
    }
  }
  outCanonical = "";
  return false;
}

bool ProfileManager::normalizeStyle(const String& raw, String& outCanonical) {
  String s = raw;
  s.trim();
  s.toLowerCase();
  if (s == "natural" || s == "professional" || s == "expressive" || s == "narrative") {
    outCanonical = s;
    return true;
  }
  outCanonical = "";
  return false;
}

bool ProfileManager::normalizeTone(const String& raw, String& outCanonical) {
  String s = raw;
  s.trim();
  s.toLowerCase();
  if (s == "friendly") {
    s = "warm";
  }
  if (s == "neutral" || s == "calm" || s == "warm" || s == "cheerful" || s == "serious") {
    outCanonical = s;
    return true;
  }
  outCanonical = "";
  return false;
}

bool ProfileManager::normalizeResponseLength(const String& raw, String& outCanonical) {
  String s = raw;
  s.trim();
  s.toLowerCase();
  if (s == "short" || s == "medium" || s == "detailed") {
    outCanonical = s;
    return true;
  }
  outCanonical = "";
  return false;
}

bool ProfileManager::normalizeInteraction(const String& raw, String& outCanonical) {
  String s = raw;
  s.trim();
  s.toLowerCase();
  if (s == "ptt") {
    outCanonical = s;
    return true;
  }
  outCanonical = "";
  return false;
}

bool ProfileManager::normalizeConfig(StudioConfig& cfg,
                                     String& outErrorCode,
                                     String& outErrorMessage) {
  String canonical;
  if (!normalizeProvider(cfg.provider, canonical)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Fournisseur non supporte (gemini ou openai requis).";
    return false;
  }
  cfg.provider = canonical;

  if (!normalizeLanguage(cfg.language, canonical)) {
    outErrorCode = "INVALID_LANGUAGE";
    outErrorMessage = "Langue non supportee par VoiceKit.";
    return false;
  }
  cfg.language = canonical;

  if (!normalizeStyle(cfg.style, canonical)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Style vocal invalide.";
    return false;
  }
  cfg.style = canonical;

  if (!normalizeTone(cfg.tone, canonical)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Ton vocal invalide.";
    return false;
  }
  cfg.tone = canonical;

  if (!normalizeResponseLength(cfg.responseLength, canonical)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Longueur de reponse invalide.";
    return false;
  }
  cfg.responseLength = canonical;

  if (!normalizeInteraction(cfg.interaction, canonical)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Mode d'interaction non supporte dans la v0.1.0.1 (ptt uniquement).";
    return false;
  }
  cfg.interaction = canonical;

  cfg.profileName = trimCopy(cfg.profileName, kMaxShortFieldLength);
  cfg.assistantName = trimCopy(cfg.assistantName, kMaxShortFieldLength);
  cfg.role = trimCopy(cfg.role, kMaxRoleLength);
  cfg.voice = trimCopy(cfg.voice, kMaxShortFieldLength);
  cfg.accent = trimCopy(cfg.accent, kMaxAccentLength);
  cfg.systemPrompt.trim();

  return validate(cfg, outErrorCode, outErrorMessage);
}

bool ProfileManager::isValidProvider(const String& provider) {
  return provider == "gemini" || provider == "openai";
}

bool ProfileManager::isValidLanguage(const String& language) {
  for (const char* lang : kSupportedLanguages) {
    if (language == lang) return true;
  }
  return false;
}

bool ProfileManager::isValidStyle(const String& style) {
  return style == "natural" || style == "professional" ||
         style == "expressive" || style == "narrative";
}

bool ProfileManager::isValidTone(const String& tone) {
  return tone == "neutral" || tone == "calm" || tone == "warm" ||
         tone == "cheerful" || tone == "serious";
}

bool ProfileManager::isValidResponseLength(const String& length) {
  return length == "short" || length == "medium" || length == "detailed";
}

bool ProfileManager::isValidInteraction(const String& interaction) {
  return interaction == "ptt";
}

bool ProfileManager::isVoiceCompatibleWithProvider(const String& provider, const String& voice) {
  String canonical;
  if (!normalizeProvider(provider, canonical)) {
    return false;
  }
  if (canonical == "gemini") {
    for (const char* v : kGeminiVoices) {
      if (voice == v) return true;
    }
    return false;
  }
  if (canonical == "openai") {
    for (const char* v : kOpenAiVoices) {
      if (voice == v) return true;
    }
    return false;
  }
  return false;
}

String ProfileManager::defaultVoiceForProvider(const String& provider) {
  String canonical;
  if (!normalizeProvider(provider, canonical)) {
    return "";
  }
  return (canonical == "openai") ? "alloy" : "Kore";
}

bool ProfileManager::validate(const StudioConfig& cfg,
                              String& outErrorCode,
                              String& outErrorMessage) {
  if (cfg.schemaVersion != kConfigSchemaVersion) {
    outErrorCode = "UNSUPPORTED_SCHEMA";
    outErrorMessage = "Version de schema de configuration non supportee.";
    return false;
  }
  if (cfg.profileName.isEmpty() || cfg.profileName.length() > kMaxShortFieldLength) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Nom de profil invalide.";
    return false;
  }
  if (cfg.assistantName.isEmpty() || cfg.assistantName.length() > kMaxShortFieldLength) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Nom d'assistant invalide.";
    return false;
  }
  if (!isValidProvider(cfg.provider)) {
    outErrorCode = "INVALID_PROVIDER";
    outErrorMessage = "Fournisseur non supporte (gemini ou openai requis).";
    return false;
  }
  if (!isValidLanguage(cfg.language)) {
    outErrorCode = "INVALID_LANGUAGE";
    outErrorMessage = "Langue non supportee par VoiceKit.";
    return false;
  }
  if (!isVoiceCompatibleWithProvider(cfg.provider, cfg.voice)) {
    outErrorCode = "INVALID_VOICE";
    outErrorMessage = "Voix incompatible avec le fournisseur actif.";
    return false;
  }
  if (!isValidStyle(cfg.style)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Style vocal invalide.";
    return false;
  }
  if (!isValidTone(cfg.tone)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Ton vocal invalide.";
    return false;
  }
  if (!isValidResponseLength(cfg.responseLength)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Longueur de reponse invalide.";
    return false;
  }
  if (!isValidInteraction(cfg.interaction)) {
    outErrorCode = "INVALID_CONFIG";
    outErrorMessage = "Mode d'interaction non supporte dans la v0.1.0 (ptt uniquement).";
    return false;
  }
  if (cfg.volume > 100) {
    outErrorCode = "INVALID_VOLUME";
    outErrorMessage = "Volume hors limites (0..100).";
    return false;
  }
  if (cfg.systemPrompt.length() > kMaxSystemPromptLength) {
    outErrorCode = "PROMPT_TOO_LONG";
    outErrorMessage = "Instructions systeme trop longues (max 1500 caracteres).";
    return false;
  }
  if (cfg.mic.speechThresholdFloorRms < 100 || cfg.mic.speechThresholdFloorRms > 2500) {
    outErrorCode = "INVALID_MIC_CONFIG";
    outErrorMessage = "Seuil RMS hors limites (100..2500).";
    return false;
  }
  if (cfg.mic.minSpeechDurationMs < 100 || cfg.mic.minSpeechDurationMs > 2000) {
    outErrorCode = "INVALID_MIC_CONFIG";
    outErrorMessage = "Duree minimale de parole hors limites (100..2000 ms).";
    return false;
  }
  if (cfg.mic.minCaptureDurationMs < 150 || cfg.mic.minCaptureDurationMs > 2000) {
    outErrorCode = "INVALID_MIC_CONFIG";
    outErrorMessage = "Duree minimale de capture hors limites (150..2000 ms).";
    return false;
  }
  if (cfg.mic.minConsecutiveSpeechMs < 60 || cfg.mic.minConsecutiveSpeechMs > 1000) {
    outErrorCode = "INVALID_MIC_CONFIG";
    outErrorMessage = "Duree continue de parole hors limites (60..1000 ms).";
    return false;
  }
  if (cfg.mic.maxRecordDurationMs < 3000 || cfg.mic.maxRecordDurationMs > 30000) {
    outErrorCode = "INVALID_MIC_CONFIG";
    outErrorMessage = "Duree maximale d'enregistrement hors limites (3000..30000 ms).";
    return false;
  }
  if (cfg.mic.silenceValidationMs < 400 || cfg.mic.silenceValidationMs > 4000) {
    outErrorCode = "INVALID_MIC_CONFIG";
    outErrorMessage = "Duree de silence hors limites (400..4000 ms).";
    return false;
  }

  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

bool ProfileManager::applyJsonPatch(JsonObjectConst obj,
                                    const StudioConfig& baseConfig,
                                    StudioConfig& outConfig,
                                    String& outErrorCode,
                                    String& outErrorMessage) {
  outConfig = baseConfig;

  if (obj["schemaVersion"].is<int>()) {
    int sv = obj["schemaVersion"].as<int>();
    if (sv != kConfigSchemaVersion) {
      outErrorCode = "UNSUPPORTED_SCHEMA";
      outErrorMessage = "Version de schema non supportee.";
      return false;
    }
    outConfig.schemaVersion = static_cast<uint8_t>(sv);
  }

  if (obj["profileName"].is<const char*>()) {
    outConfig.profileName = trimCopy(obj["profileName"].as<const char*>(), kMaxShortFieldLength);
  }
  if (obj["assistantName"].is<const char*>()) {
    outConfig.assistantName = trimCopy(obj["assistantName"].as<const char*>(), kMaxShortFieldLength);
  }
  if (obj["role"].is<const char*>()) {
    outConfig.role = trimCopy(obj["role"].as<const char*>(), kMaxRoleLength);
  }

  bool providerChanged = false;
  if (obj["provider"].is<const char*>()) {
    String canonicalProvider;
    if (!normalizeProvider(obj["provider"].as<const char*>(), canonicalProvider)) {
      outErrorCode = "INVALID_PROVIDER";
      outErrorMessage = "Fournisseur non supporte (gemini ou openai requis).";
      return false;
    }
    providerChanged = (canonicalProvider != outConfig.provider);
    outConfig.provider = canonicalProvider;
  }

  if (obj["language"].is<const char*>()) {
    String canonicalLang;
    if (!normalizeLanguage(obj["language"].as<const char*>(), canonicalLang)) {
      outErrorCode = "INVALID_LANGUAGE";
      outErrorMessage = "Langue non supportee par VoiceKit.";
      return false;
    }
    outConfig.language = canonicalLang;
  }

  if (obj["voice"].is<const char*>()) {
    outConfig.voice = trimCopy(obj["voice"].as<const char*>(), kMaxShortFieldLength);
  } else if (providerChanged && !isVoiceCompatibleWithProvider(outConfig.provider, outConfig.voice)) {
    outConfig.voice = defaultVoiceForProvider(outConfig.provider);
  }

  if (obj["style"].is<const char*>()) {
    String canonicalStyle;
    if (!normalizeStyle(obj["style"].as<const char*>(), canonicalStyle)) {
      outErrorCode = "INVALID_CONFIG";
      outErrorMessage = "Style vocal invalide.";
      return false;
    }
    outConfig.style = canonicalStyle;
  }
  if (obj["tone"].is<const char*>()) {
    String canonicalTone;
    if (!normalizeTone(obj["tone"].as<const char*>(), canonicalTone)) {
      outErrorCode = "INVALID_CONFIG";
      outErrorMessage = "Ton vocal invalide.";
      return false;
    }
    outConfig.tone = canonicalTone;
  }
  if (obj["accent"].is<const char*>()) {
    outConfig.accent = trimCopy(obj["accent"].as<const char*>(), kMaxAccentLength);
  }
  if (obj["responseLength"].is<const char*>()) {
    String canonicalLen;
    if (!normalizeResponseLength(obj["responseLength"].as<const char*>(), canonicalLen)) {
      outErrorCode = "INVALID_CONFIG";
      outErrorMessage = "Longueur de reponse invalide.";
      return false;
    }
    outConfig.responseLength = canonicalLen;
  }
  if (obj["volume"].is<int>()) {
    int v = obj["volume"].as<int>();
    if (v < 0 || v > 100) {
      outErrorCode = "INVALID_VOLUME";
      outErrorMessage = "Volume hors limites (0..100).";
      return false;
    }
    outConfig.volume = static_cast<uint8_t>(v);
  }
  if (obj["muted"].is<bool>()) {
    outConfig.muted = obj["muted"].as<bool>();
  }
  if (obj["interaction"].is<const char*>()) {
    String canonicalInter;
    if (!normalizeInteraction(obj["interaction"].as<const char*>(), canonicalInter)) {
      outErrorCode = "INVALID_CONFIG";
      outErrorMessage = "Mode d'interaction non supporte dans la v0.1.0.1 (ptt uniquement).";
      return false;
    }
    outConfig.interaction = canonicalInter;
  }
  if (obj["systemPrompt"].is<const char*>()) {
    String sp = obj["systemPrompt"].as<const char*>();
    sp.trim();
    if (sp.length() > kMaxSystemPromptLength) {
      outErrorCode = "PROMPT_TOO_LONG";
      outErrorMessage = "Instructions systeme trop longues (max 1500 caracteres).";
      return false;
    }
    outConfig.systemPrompt = sp;
  }

  if (obj["mic"].is<JsonObjectConst>()) {
    JsonObjectConst mic = obj["mic"].as<JsonObjectConst>();
    if (mic["speechThresholdFloorRms"].is<int>()) {
      int v = mic["speechThresholdFloorRms"].as<int>();
      if (v < 100 || v > 2500) {
        outErrorCode = "INVALID_MIC_CONFIG";
        outErrorMessage = "Seuil RMS hors limites (100..2500).";
        return false;
      }
      outConfig.mic.speechThresholdFloorRms = static_cast<uint32_t>(v);
    }
    if (mic["minSpeechDurationMs"].is<int>()) {
      int v = mic["minSpeechDurationMs"].as<int>();
      if (v < 100 || v > 2000) {
        outErrorCode = "INVALID_MIC_CONFIG";
        outErrorMessage = "Duree minimale de parole hors limites (100..2000 ms).";
        return false;
      }
      outConfig.mic.minSpeechDurationMs = static_cast<uint32_t>(v);
    }
    if (mic["minCaptureDurationMs"].is<int>()) {
      int v = mic["minCaptureDurationMs"].as<int>();
      if (v < 150 || v > 2000) {
        outErrorCode = "INVALID_MIC_CONFIG";
        outErrorMessage = "Duree minimale de capture hors limites (150..2000 ms).";
        return false;
      }
      outConfig.mic.minCaptureDurationMs = static_cast<uint32_t>(v);
    }
    if (mic["minConsecutiveSpeechMs"].is<int>()) {
      int v = mic["minConsecutiveSpeechMs"].as<int>();
      if (v < 60 || v > 1000) {
        outErrorCode = "INVALID_MIC_CONFIG";
        outErrorMessage = "Duree continue de parole hors limites (60..1000 ms).";
        return false;
      }
      outConfig.mic.minConsecutiveSpeechMs = static_cast<uint32_t>(v);
    }
    if (mic["maxRecordDurationMs"].is<int>()) {
      int v = mic["maxRecordDurationMs"].as<int>();
      if (v < 3000 || v > 30000) {
        outErrorCode = "INVALID_MIC_CONFIG";
        outErrorMessage = "Duree maximale d'enregistrement hors limites (3000..30000 ms).";
        return false;
      }
      outConfig.mic.maxRecordDurationMs = static_cast<uint32_t>(v);
    }
    if (mic["silenceValidationMs"].is<int>()) {
      int v = mic["silenceValidationMs"].as<int>();
      if (v < 400 || v > 4000) {
        outErrorCode = "INVALID_MIC_CONFIG";
        outErrorMessage = "Duree de silence hors limites (400..4000 ms).";
        return false;
      }
      outConfig.mic.silenceValidationMs = static_cast<uint32_t>(v);
    }
  }

  return validate(outConfig, outErrorCode, outErrorMessage);
}

void ProfileManager::writeToJson(const StudioConfig& cfg, JsonObject obj) {
  obj["schemaVersion"] = cfg.schemaVersion;
  obj["profileName"] = cfg.profileName;
  obj["assistantName"] = cfg.assistantName;
  obj["role"] = cfg.role;
  obj["provider"] = cfg.provider;
  obj["language"] = cfg.language;
  obj["voice"] = cfg.voice;
  obj["style"] = cfg.style;
  obj["tone"] = cfg.tone;
  obj["accent"] = cfg.accent;
  obj["responseLength"] = cfg.responseLength;
  obj["volume"] = cfg.volume;
  obj["muted"] = cfg.muted;
  obj["interaction"] = cfg.interaction;
  obj["systemPrompt"] = cfg.systemPrompt;

  JsonObject mic = obj["mic"].to<JsonObject>();
  mic["speechThresholdFloorRms"] = cfg.mic.speechThresholdFloorRms;
  mic["minSpeechDurationMs"] = cfg.mic.minSpeechDurationMs;
  mic["minCaptureDurationMs"] = cfg.mic.minCaptureDurationMs;
  mic["minConsecutiveSpeechMs"] = cfg.mic.minConsecutiveSpeechMs;
  mic["maxRecordDurationMs"] = cfg.mic.maxRecordDurationMs;
  mic["silenceValidationMs"] = cfg.mic.silenceValidationMs;
}

String ProfileManager::serializeToString(const StudioConfig& cfg) {
  JsonDocument doc;
  writeToJson(cfg, doc.to<JsonObject>());
  String out;
  serializeJson(doc, out);
  return out;
}

bool ProfileManager::deserializeFromString(const String& json,
                                           StudioConfig& outConfig,
                                           String& outErrorCode,
                                           String& outErrorMessage) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, json);
  if (err || !doc.is<JsonObject>()) {
    outErrorCode = "INVALID_JSON";
    outErrorMessage = "Configuration JSON corrompue ou invalide.";
    return false;
  }
  return applyJsonPatch(doc.as<JsonObjectConst>(), makeDefaultConfig(), outConfig, outErrorCode, outErrorMessage);
}

String ProfileManager::buildEffectiveSystemPrompt(const StudioConfig& cfg) {
  String prompt = cfg.systemPrompt;
  prompt.trim();

  if (prompt.isEmpty()) {
    prompt = "Tu t'appelles " + cfg.assistantName + ".";
    if (!cfg.role.isEmpty()) {
      prompt += " Ton role : " + cfg.role + ".";
    }
  }

  if (cfg.responseLength == "short") {
    prompt += " Garde tes reponses breves (1 a 3 phrases).";
  } else if (cfg.responseLength == "medium") {
    prompt += " Reponds de facon claire et structuree en un court paragraphe.";
  } else if (cfg.responseLength == "detailed") {
    prompt += " Donne des explications detaillees et pedagogiques.";
  }

  return prompt;
}

bool ProfileManager::equals(const StudioConfig& a, const StudioConfig& b) {
  return a.schemaVersion == b.schemaVersion &&
         a.profileName == b.profileName &&
         a.assistantName == b.assistantName &&
         a.role == b.role &&
         a.provider == b.provider &&
         a.language == b.language &&
         a.voice == b.voice &&
         a.style == b.style &&
         a.tone == b.tone &&
         a.accent == b.accent &&
         a.responseLength == b.responseLength &&
         a.volume == b.volume &&
         a.muted == b.muted &&
         a.interaction == b.interaction &&
         a.systemPrompt == b.systemPrompt &&
         a.mic.speechThresholdFloorRms == b.mic.speechThresholdFloorRms &&
         a.mic.minSpeechDurationMs == b.mic.minSpeechDurationMs &&
         a.mic.minCaptureDurationMs == b.mic.minCaptureDurationMs &&
         a.mic.minConsecutiveSpeechMs == b.mic.minConsecutiveSpeechMs &&
         a.mic.maxRecordDurationMs == b.mic.maxRecordDurationMs &&
         a.mic.silenceValidationMs == b.mic.silenceValidationMs;
}

}  // namespace vkstudio
