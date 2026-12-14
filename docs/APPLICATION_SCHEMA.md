# Schéma déclaratif des applications — VoiceKit Studio v0.7.0

## 1. Principes

Chaque application VoiceKit Studio est décrite par un document **JSON déclaratif et versionné** (`schemaVersion: 1`).

- **Aucun code exécutable** (pas de JavaScript, pas de Python, pas de bytecode).
- **Aucun secret autorisé** : toute clé API, mot de passe Wi-Fi, jeton ou motif secret (`AIza...`, `sk-...`) entraîne un rejet immédiat côté Studio et côté CoreS3.
- **Taille maximale** : `32 768` octets (32 Ko UTF-8).
- **Intégrité** : vérification CRC32 IEEE 802.3 lors du transfert USB fragmenté et lors du stockage persistant LittleFS.

---

## 2. Structure générale (Schéma v1)

| Champ | Type | Obligatoire | Description |
| :--- | :--- | :--- | :--- |
| `schemaVersion` | `number` | Oui | Doit être égal à `1`. |
| `id` | `string` | Oui | Identifiant unique en slug (`^[a-z0-9][a-z0-9_-]{0,47}$`). |
| `version` | `string` | Oui | Version sémantique de l'application (max 24 caractères, ex. `"0.1.0"`). |
| `name` | `object` ou `string` | Oui | Nom localisé `{"fr": "...", "en": "..."}`. |
| `type` | `string` | Oui | Type de moteur embarqué : `"assistant"` ou `"quiz"`. |
| `capabilities` | `string[]` | Recommandé | Capacités matérielles obligatoires (`display`, `touch`, `microphone`, `speaker`, `buttons`, `leds`, `storage`, `sensors`, `tts`, `stt`). |
| `optionalCapabilities` | `string[]` | Non | Capacités optionnelles permettant un mode dégradé gracieux (ex. `["tts", "stt"]`). |
| `settings` | `object` | Selon `type` | Paramètres de l'application. |
| `questions` | `array` | Si `type="quiz"` | Liste des questions (1 à 50). |

---

## 3. Règles spécifiques au type `quiz`

### `settings`

| Champ | Type | Valeurs | Défaut |
| :--- | :--- | :--- | :--- |
| `topic` | `string` | Identifiant du thème (`general`, `geography`, `science`, ou thème personnalisé) | `"general"` |
| `questionCount` | `integer` | `1 .. questions.length` | `5` |
| `language` | `string` | `"fr-CH"`, `"fr-FR"`, `"en-US"`, `"en-GB"` | `"fr-CH"` |
| `voiceEnabled` | `boolean` | Active la lecture vocale TTS des questions et résultats si disponible | `true` |
| `randomOrder` | `boolean` | `true` (tirage Fisher-Yates sans répétition) ou `false` (ordre séquentiel) | `true` |
| `feedback` | `string` | `"immediate"` (après chaque question) ou `"final"` (récapitulatif en fin de partie) | `"immediate"` |

### `questions[]`

Chaque élément doit contenir :
- `id` (`string`) : identifiant unique de la question (ex. `"geo-001"`).
- `text` (`{"fr": "...", "en": "..."}`) : intitulé de la question.
- `answers` (`array` de **3** éléments `{"fr": "...", "en": "..."}`) : réponses A, B et C.
- `correctIndex` (`0 | 1 | 2`) : index de la bonne réponse (calcul de score 100 % déterministe dans `QuizEngine`).

---

## 4. Exemple complet valide

```json
{
  "schemaVersion": 1,
  "id": "interactive-quiz",
  "version": "0.1.0",
  "name": {
    "fr": "Quiz interactif",
    "en": "Interactive Quiz"
  },
  "type": "quiz",
  "capabilities": ["display", "touch"],
  "optionalCapabilities": ["tts", "stt"],
  "settings": {
    "topic": "geography",
    "questionCount": 5,
    "language": "fr-CH",
    "voiceEnabled": true,
    "randomOrder": true,
    "feedback": "immediate"
  },
  "questions": [
    {
      "id": "geo-001",
      "text": {
        "fr": "Quelle est la capitale de la Suisse ?",
        "en": "What is the capital of Switzerland?"
      },
      "answers": [
        { "fr": "Genève", "en": "Geneva" },
        { "fr": "Berne", "en": "Bern" },
        { "fr": "Zurich", "en": "Zurich" }
      ],
      "correctIndex": 1
    }
  ]
}
```

---

## 5. Sécurité et compatibilité matérielle

- **Rejet des secrets** : les clés `apiKey`, `api_key`, `geminiApiKey`, `openAiApiKey`, `wifiPassword`, `password`, `passphrase`, `secret`, `token`, `accessToken`, `authorization`, `privateKey`, `credentials` sont interdites à toute profondeur du JSON, ainsi que les chaînes correspondant à des motifs de clés API (`AIza...`, `sk-...`).
- **Capacités matérielles** : le CoreS3 annonce ses capacités réelles (`["display", "touch", "microphone", "speaker", "storage"]`). Toute application exigeant une capacité absente (ex. `leds` ou `sensors`) est refusée proprement avec `INCOMPATIBLE_CAPABILITIES` sans altérer l'application active.
