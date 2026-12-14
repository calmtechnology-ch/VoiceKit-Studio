#include "ApplicationValidator.h"
#include "AppConfig.h"
#include "Version.h"

namespace vkstudio {

namespace {

const char* kForbiddenSecretKeys[] = {
    "apikey",        "api_key",        "geminiapikey",  "openaiapikey",
    "wifipassword",  "wifi_password",  "password",      "passphrase",
    "secret",        "token",          "accesstoken",   "authorization",
    "privatekey",    "private_key",    "credentials",   "credential"
};

bool isForbiddenKeyName(const char* rawKey) {
  if (!rawKey) return false;
  String lower(rawKey);
  lower.toLowerCase();
  for (const char* forbidden : kForbiddenSecretKeys) {
    if (lower == forbidden) return true;
  }
  return false;
}

String readLocalizedString(JsonVariantConst node, const char* primaryLang, const char* fallbackLang) {
  if (node.is<const char*>()) {
    return String(node.as<const char*>());
  }
  if (node.is<JsonObjectConst>()) {
    JsonObjectConst obj = node.as<JsonObjectConst>();
    if (obj[primaryLang].is<const char*>()) {
      String s = obj[primaryLang].as<const char*>();
      if (!s.isEmpty()) return s;
    }
    if (obj[fallbackLang].is<const char*>()) {
      String s = obj[fallbackLang].as<const char*>();
      if (!s.isEmpty()) return s;
    }
  }
  return "";
}

}  // namespace

bool ApplicationValidator::isValidSlug(const String& id) {
  if (id.isEmpty() || id.length() > 48) return false;
  for (size_t i = 0; i < id.length(); ++i) {
    char c = id[i];
    bool ok = (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_';
    if (!ok) return false;
  }
  return true;
}

bool ApplicationValidator::looksLikeSecretValue(const String& value) {
  if (value.length() < 20) return false;
  if (value.indexOf("AIza") >= 0 && value.length() >= 30) return true;
  if (value.startsWith("sk-") && value.length() >= 24) return true;
  return false;
}

bool ApplicationValidator::containsForbiddenSecret(JsonVariantConst node, String& outOffendingKey) {
  if (node.is<JsonObjectConst>()) {
    for (JsonPairConst kv : node.as<JsonObjectConst>()) {
      if (isForbiddenKeyName(kv.key().c_str())) {
        outOffendingKey = kv.key().c_str();
        return true;
      }
      if (containsForbiddenSecret(kv.value(), outOffendingKey)) {
        return true;
      }
    }
  } else if (node.is<JsonArrayConst>()) {
    for (JsonVariantConst item : node.as<JsonArrayConst>()) {
      if (containsForbiddenSecret(item, outOffendingKey)) {
        return true;
      }
    }
  } else if (node.is<const char*>()) {
    String val(node.as<const char*>());
    if (looksLikeSecretValue(val)) {
      outOffendingKey = "secret_pattern";
      return true;
    }
  }
  return false;
}

bool ApplicationValidator::validateRawJson(const String& rawJson,
                                           const HardwareCapabilities& hwCaps,
                                           ValidatedAppMeta& outMeta,
                                           QuizDefinition* outQuizDef,
                                           String& outErrorCode,
                                           String& outErrorMessage) {
  outMeta = ValidatedAppMeta();
  outMeta.byteSize = rawJson.length();

  if (rawJson.isEmpty()) {
    outErrorCode = "INVALID_APPLICATION";
    outErrorMessage = "Definition d'application vide.";
    return false;
  }
  if (rawJson.length() > kMaxApplicationJsonBytes) {
    outErrorCode = "APPLICATION_TOO_LARGE";
    outErrorMessage = "Definition depassant la taille maximale autorisee (32 Ko).";
    return false;
  }

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, rawJson);
  if (err || !doc.is<JsonObject>()) {
    outErrorCode = "INVALID_JSON";
    outErrorMessage = String("JSON d'application invalide : ") + err.c_str();
    return false;
  }

  JsonObjectConst root = doc.as<JsonObjectConst>();

  String offendingKey;
  if (containsForbiddenSecret(root, offendingKey)) {
    outErrorCode = "SECRET_NOT_ALLOWED";
    outErrorMessage = "Champ ou motif secret interdit dans une application (" + offendingKey + ").";
    return false;
  }

  int schemaVer = root["schemaVersion"] | 0;
  if (schemaVer != kApplicationSchemaVersion) {
    outErrorCode = "UNSUPPORTED_SCHEMA";
    outErrorMessage = "Version de schema applicatif non supportee (schemaVersion=1 attendu).";
    return false;
  }
  outMeta.schemaVersion = static_cast<uint8_t>(schemaVer);

  String id = root["id"] | "";
  id.trim();
  if (!isValidSlug(id)) {
    outErrorCode = "INVALID_APP_ID";
    outErrorMessage = "Identifiant d'application invalide.";
    return false;
  }
  outMeta.id = id;

  String version = root["version"] | "";
  version.trim();
  if (version.isEmpty() || version.length() > 24) {
    outErrorCode = "INVALID_APP_VERSION";
    outErrorMessage = "Version d'application manquante ou invalide.";
    return false;
  }
  outMeta.version = version;

  String type = root["type"] | "";
  type.trim();
  if (type != "assistant" && type != "quiz") {
    outErrorCode = "UNSUPPORTED_APP_TYPE";
    outErrorMessage = "Type d'application non supporte : " + type;
    return false;
  }
  outMeta.type = type;

  outMeta.nameFr = readLocalizedString(root["name"], "fr", "en");
  outMeta.nameEn = readLocalizedString(root["name"], "en", "fr");
  if (outMeta.nameFr.isEmpty()) {
    outErrorCode = "INVALID_APPLICATION";
    outErrorMessage = "Nom de l'application manquant.";
    return false;
  }

  // Vérification des capacités matérielles obligatoires
  if (root["capabilities"].is<JsonArrayConst>()) {
    for (JsonVariantConst capVal : root["capabilities"].as<JsonArrayConst>()) {
      if (!capVal.is<const char*>()) {
        outErrorCode = "INVALID_CAPABILITY";
        outErrorMessage = "Capacite obligatoire invalide.";
        return false;
      }
      String cap = capVal.as<const char*>();
      if (!hwCaps.hasCapability(cap)) {
        outErrorCode = "INCOMPATIBLE_CAPABILITIES";
        outErrorMessage = "Capacite materielle non disponible sur cet appareil : " + cap;
        return false;
      }
    }
  }

  if (type == "assistant") {
    outErrorCode = "";
    outErrorMessage = "";
    return true;
  }

  // Validation spécifique Quiz
  if (!root["questions"].is<JsonArrayConst>()) {
    outErrorCode = "INVALID_QUIZ";
    outErrorMessage = "Tableau 'questions' manquant dans le quiz.";
    return false;
  }

  JsonArrayConst questionsArr = root["questions"].as<JsonArrayConst>();
  if (questionsArr.size() == 0) {
    outErrorCode = "INVALID_QUIZ";
    outErrorMessage = "Le quiz doit contenir au moins une question.";
    return false;
  }
  if (questionsArr.size() > kMaxQuizQuestions) {
    outErrorCode = "INVALID_QUIZ";
    outErrorMessage = "Trop de questions dans le quiz (maximum 50).";
    return false;
  }

  QuizDefinition parsedQuiz;
  parsedQuiz.id = outMeta.id;
  parsedQuiz.version = outMeta.version;
  parsedQuiz.nameFr = outMeta.nameFr;
  parsedQuiz.nameEn = outMeta.nameEn;

  if (root["settings"].is<JsonObjectConst>()) {
    JsonObjectConst st = root["settings"].as<JsonObjectConst>();
    parsedQuiz.settings.topic = String(st["topic"] | "general");
    parsedQuiz.settings.language = String(st["language"] | "fr-CH");
    parsedQuiz.settings.voiceEnabled = st["voiceEnabled"] | true;
    parsedQuiz.settings.randomOrder = st["randomOrder"] | true;
    String fb = String(st["feedback"] | "immediate");
    if (fb != "immediate" && fb != "final") {
      outErrorCode = "INVALID_QUIZ_SETTINGS";
      outErrorMessage = "Mode de correction invalide (immediate ou final attendu).";
      return false;
    }
    parsedQuiz.settings.feedbackImmediate = (fb == "immediate");
    int qCount = st["questionCount"] | static_cast<int>(questionsArr.size());
    if (qCount < 1) {
      outErrorCode = "INVALID_QUIZ_SETTINGS";
      outErrorMessage = "Nombre de questions invalide.";
      return false;
    }
    if (static_cast<size_t>(qCount) > questionsArr.size()) {
      qCount = static_cast<int>(questionsArr.size());
    }
    parsedQuiz.settings.questionCount = static_cast<uint16_t>(qCount);
  } else {
    parsedQuiz.settings.questionCount = static_cast<uint16_t>(questionsArr.size());
  }

  parsedQuiz.questions.reserve(questionsArr.size());
  size_t qIdx = 0;
  for (JsonVariantConst qNode : questionsArr) {
    if (!qNode.is<JsonObjectConst>()) {
      outErrorCode = "INVALID_QUIZ_QUESTION";
      outErrorMessage = "Question #" + String(qIdx + 1) + " mal formee.";
      return false;
    }
    JsonObjectConst qObj = qNode.as<JsonObjectConst>();
    QuizQuestion q;
    q.id = String(qObj["id"] | ("q-" + String(qIdx + 1)).c_str());
    q.textFr = readLocalizedString(qObj["text"], "fr", "en");
    q.textEn = readLocalizedString(qObj["text"], "en", "fr");
    if (q.textFr.isEmpty()) {
      outErrorCode = "INVALID_QUIZ_QUESTION";
      outErrorMessage = "Texte manquant pour la question #" + String(qIdx + 1) + ".";
      return false;
    }

    if (!qObj["answers"].is<JsonArrayConst>() || qObj["answers"].as<JsonArrayConst>().size() != 3) {
      outErrorCode = "INVALID_QUIZ_QUESTION";
      outErrorMessage = "La question #" + String(qIdx + 1) + " doit contenir exactement 3 reponses.";
      return false;
    }

    JsonArrayConst ansArr = qObj["answers"].as<JsonArrayConst>();
    for (int a = 0; a < 3; ++a) {
      q.answersFr[a] = readLocalizedString(ansArr[a], "fr", "en");
      q.answersEn[a] = readLocalizedString(ansArr[a], "en", "fr");
      if (q.answersFr[a].isEmpty()) {
        outErrorCode = "INVALID_QUIZ_QUESTION";
        outErrorMessage = "Reponse vide pour la question #" + String(qIdx + 1) + ".";
        return false;
      }
    }

    int correctIdx = qObj["correctIndex"] | -1;
    if (correctIdx < 0 || correctIdx > 2) {
      outErrorCode = "INVALID_QUIZ_QUESTION";
      outErrorMessage = "correctIndex invalide pour la question #" + String(qIdx + 1) + " (0..2 attendu).";
      return false;
    }
    q.correctIndex = static_cast<uint8_t>(correctIdx);
    parsedQuiz.questions.push_back(std::move(q));
    qIdx++;
  }

  outMeta.questionCount = static_cast<uint16_t>(parsedQuiz.questions.size());
  if (outQuizDef) {
    *outQuizDef = std::move(parsedQuiz);
  }
  outErrorCode = "";
  outErrorMessage = "";
  return true;
}

}  // namespace vkstudio
