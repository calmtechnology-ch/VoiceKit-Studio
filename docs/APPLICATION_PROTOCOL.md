# Protocole USB Applications — VoiceKit Studio v0.7.0 / Firmware v0.5.0

Cette spécification étend le protocole NDJSON v1 existant (`docs/PROTOCOL.md`) sans casser aucune commande v0.1.0–v0.4.1.

## 1. Détection de compatibilité

Le firmware CoreS3 `v0.5.0` annonce dans `get_capabilities` :

```json
{
  "supportsApplications": true,
  "applicationEngineVersion": 1,
  "maxApplicationBytes": 32768,
  "hardwareCapabilities": ["display", "touch", "microphone", "speaker", "storage"]
}
```

Avec un firmware `v0.4.1` (`supportsApplications` absent ou `false`), VoiceKit Studio n'envoie **aucune** des commandes ci-dessous et conserve l'intégralité du fonctionnement de l'Assistant personnel.

---

## 2. Commandes applicatives

| Commande | Paramètres (`data`) | Effet |
| :--- | :--- | :--- |
| `get_applications` | — | Retourne les capacités du moteur, les types supportés (`assistant`, `quiz`), `activeId`, `persistedId` et la liste des applications chargées. |
| `get_active_application` | — | Retourne l'application réellement active sur le CoreS3 (source de vérité), son état (`RUNNING` / `PREVIEW`), `preview` et `persistedId`. |
| `get_application_status` | — | Retourne l'application active + l'état runtime détaillé (pour un quiz : écran courant, question, score, pourcentage, disponibilité TTS). |
| `get_application_config` | — | Retourne la configuration active de l'application courante. |
| `validate_application` | `{ definition }` | Valide un JSON déclaratif (schéma, capacités, zéro secret) sans l'exécuter. |
| `preview_application` | `{ definition }` | Exécute temporairement une application compacte (`<= 2400` o) sans écraser l'application persistée en LittleFS. |
| `activate_application` | `{ definition }` | Valide, enregistre dans LittleFS (`/vkapps/`) et démarre une application compacte. |
| `stop_application` | — | Arrête l'application en cours ; restaure l'application persistée si un essai était actif, sinon revient à l'assistant personnel. |
| `restore_application` | — | Recharge et démarre l'application persistée dans LittleFS (ou repli sûr sur l'assistant personnel). |

---

## 3. Transfert fragmenté (définitions > 2 400 octets)

La limite d'une trame NDJSON étant de `4 096` octets côté CoreS3, les définitions plus grandes (ex. Quiz complet) sont transmises par blocs avec contrôle d'intégrité **CRC32** :

1. **`app_transfer_begin`**
   `{ "transferId": "app-...", "mode": "validate|preview|activate", "totalBytes": 4210, "totalChunks": 5, "crc32": "a1b2c3d4" }`
   → Réponse : `{ "accepted": true, "transferId": "...", "totalBytes": 4210, "totalChunks": 5 }`

2. **`app_transfer_chunk`** (répété pour `index = 0 .. totalChunks - 1`)
   `{ "transferId": "app-...", "index": 0, "chunk": "{...}" }`
   → Accusé de réception : `{ "transferId": "...", "index": 0, "receivedBytes": 1024 }`

3. **`app_transfer_commit`**
   `{ "transferId": "app-..." }`
   → Le CoreS3 vérifie la taille exacte, le CRC32, le schéma JSON, l'absence de secrets et les capacités matérielles **avant** de prévisualiser ou d'enregistrer dans LittleFS.

4. **`app_transfer_abort`**
   `{ "transferId": "app-..." }`
   → Libère immédiatement le tampon de transfert sans affecter l'application active. Un timeout automatique de `10 s` nettoie également tout transfert interrompu par une déconnexion USB.

---

## 4. Événements asynchrones (`ev`)

| Événement | Données principales |
| :--- | :--- |
| `application_loaded` | `id`, `type`, `version`, `preview`, `loadDurationMs` |
| `application_started` | `id`, `type`, `preview` |
| `application_changed` | `id`, `type`, `state`, `preview`, `persistedId`, `reason` |
| `application_stopped` | `id` |
| `application_error` | `code`, `message` |
| `quiz_progress` | `appId`, `questionIndex`, `totalQuestions`, `score`, `questionId` |
| `quiz_answer` | `appId`, `questionIndex`, `selectedIndex`, `correctIndex`, `correct`, `score`, `totalQuestions` |
| `quiz_completed` | `appId`, `score`, `totalQuestions`, `percent`, `topic` |

---

## 5. Codes d'erreur applicatifs

`INVALID_APPLICATION`, `APPLICATION_TOO_LARGE`, `SECRET_NOT_ALLOWED`, `UNSUPPORTED_SCHEMA`, `INVALID_APP_ID`, `INVALID_APP_VERSION`, `UNSUPPORTED_APP_TYPE`, `INCOMPATIBLE_CAPABILITIES`, `INVALID_QUIZ`, `INVALID_QUIZ_SETTINGS`, `INVALID_QUIZ_QUESTION`, `TRANSFER_NOT_FOUND`, `TRANSFER_SEQUENCE_ERROR`, `TRANSFER_OVERFLOW`, `TRANSFER_INCOMPLETE`, `CHECKSUM_MISMATCH`, `TRANSFER_TIMEOUT`, `STORAGE_UNAVAILABLE`, `STORAGE_FAILED`, `STORAGE_VERIFY_FAILED`.
