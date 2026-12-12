#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include "AppConfig.h"

namespace vkstudio {

class ProfileManager {
 public:
  static StudioConfig makeDefaultConfig();

  static bool isValidProvider(const String& provider);
  static bool isValidLanguage(const String& language);
  static bool isValidStyle(const String& style);
  static bool isValidTone(const String& tone);
  static bool isValidResponseLength(const String& length);
  static bool isValidInteraction(const String& interaction);
  static bool isVoiceCompatibleWithProvider(const String& provider, const String& voice);
  static String defaultVoiceForProvider(const String& provider);

  // Valide une configuration complète et retourne un code d'erreur explicite si invalide
  static bool validate(const StudioConfig& cfg, String& outErrorCode, String& outErrorMessage);

  // Applique un patch JSON partiel ou complet sur baseConfig -> outConfig
  static bool applyJsonPatch(JsonObjectConst obj,
                             const StudioConfig& baseConfig,
                             StudioConfig& outConfig,
                             String& outErrorCode,
                             String& outErrorMessage);

  // Sérialisation / désérialisation JSON (strictement sans secrets)
  static void writeToJson(const StudioConfig& cfg, JsonObject obj);
  static String serializeToString(const StudioConfig& cfg);
  static bool deserializeFromString(const String& json,
                                    StudioConfig& outConfig,
                                    String& outErrorCode,
                                    String& outErrorMessage);

  // Construit les instructions finales effectivement transmises au fournisseur IA
  static String buildEffectiveSystemPrompt(const StudioConfig& cfg);
  static bool equals(const StudioConfig& a, const StudioConfig& b);
};

}  // namespace vkstudio
