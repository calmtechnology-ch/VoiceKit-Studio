# Protocole USB NDJSON — VoiceKit-Studio v0.1.0

## 1. Transport

- **Interface** : USB CDC via Web Serial API (Chrome / Edge sous Windows 11).
- **Débit** : `115200` bauds, `8N1`.
- **Encodage** : UTF-8, format **NDJSON** (un objet JSON par ligne, terminé par `\n`).
- **Taille maximale d'une ligne** : `4096` octets côté firmware (`16384` octets de tampon côté navigateur).
- **Séparation des logs** : Les lignes émises par VoiceKit ou ESP-IDF ne commençant pas par `{` (ou ne contenant pas `"v":1`) sont traitées comme des journaux firmware et n'interrompent jamais le protocole.

## 2. Format des trames

### Requête (Navigateur → CoreS3)
```json
{"v":1,"id":3,"cmd":"apply_config","data":{"volume":65}}
```

### Réponse explicite (CoreS3 → Navigateur)
Succès :
```json
{"v":1,"id":3,"ok":true,"cmd":"apply_config","data":{...}}
```
Erreur :
```json
{"v":1,"id":3,"ok":false,"cmd":"apply_config","error":"INVALID_VOLUME","message":"Volume hors limites (0..100)."}
```

> Les opérations asynchrones (changement de fournisseur, ouverture de session IA, lecture TTS) retournent immédiatement une réponse d'acceptation (`"ok":true,"accepted":true,"async":true`), puis le résultat effectif est notifié par un événement (`session_changed`, `config_applied`, `audio_started`, `audio_finished`, `error`).

### Événement asynchrone (CoreS3 → Navigateur)
```json
{"v":1,"ev":"status_changed","ts":12450,"data":{"state":"READY","interactionState":"READY"}}
```

## 3. Commandes supportées

| Commande | Paramètres (`data`) | Effet |
| :--- | :--- | :--- |
| `hello` | — | Identifie le firmware (`firmware: "VoiceKit-Studio"`, `version`, `voiceKitVersion`, `board`, `protocolVersion`). |
| `get_capabilities` | — | Retourne les capacités réelles (fournisseurs, présence clés API sans les exposer, modes, limites de prompt, paramètres natifs vs textuels). |
| `get_status` | — | État instantané (Wi-Fi, RSSI, session IA, état interaction, micro, audio, volume, muet, niveau audio). |
| `get_config` | — | Retourne `active` (RAM), `saved` (NVS ou `null`), `hasSaved` et `effectivePrompt`. |
| `apply_config` | Objet partiel ou complet `StudioConfig` | Valide et applique en RAM sans écrire en NVS. Reconnecte la session si fournisseur/voix/langue/style/ton/accent changent. |
| `save_config` | Optionnel `StudioConfig` | Valide, applique et enregistre durablement en NVS (`Preferences`) avec vérification de relecture. |
| `restore_config` | — | Recharge la dernière configuration enregistrée en NVS et l'applique en RAM. |
| `get_voices` | Optionnel `{"provider":"gemini"|"openai"}` | Retourne le catalogue réel des voix et langues supportées par VoiceKit. |
| `test_voice` | `{"text":"..."}` | Prononce réellement le texte sur le haut-parleur du CoreS3 via `VoxCoreVoice::say()`. |
| `test_tone` | — | Émet un bip de test matériel sur le haut-parleur (`M5.Speaker.tone`) si le moteur est disponible. |
| `start_capture` | — | Déclenche le 1er clic Push-to-Talk (`VoiceInteractionController::onTalkClick()`). |
| `finish_capture` | — | Déclenche le 2e clic Push-to-Talk (`VoiceInteractionController::onTalkClick()`). |
| `stop` | — | Priorité absolue : interrompt immédiatement capture, génération, lecture audio ou reconnexion (`triggerStop()` + `voice.stop()`). |
| `get_diagnostics` | — | Retourne les métriques réelles (heap, min heap, largest block, DMA, PSRAM, tâches, RSSI, durée moyenne `voice.update()`, reconnexions, erreurs, latence). |
| `reset_defaults` | Optionnel `{"persist":false}` | Réinitialise la configuration aux valeurs par défaut validées. |

## 4. Événements asynchrones (`ev`)

- `status_changed` : changement d'état global, d'interaction ou de volume/muet.
- `wifi_changed` : connexion/déconnexion Wi-Fi et RSSI.
- `session_changed` : changement d'état de session IA, fournisseur ou modèle.
- `config_applied` : confirmation d'application effective en RAM (y compris après reconnexion profil).
- `config_saved` : confirmation d'écriture durable en NVS.
- `audio_started` / `audio_finished` : début et fin de restitution audio sur le haut-parleur.
- `capture_started` / `capture_finished` : début et fin de capture micro (avec cause de rejet si silence).
- `error` : erreur exploitable (code + message).
- `diagnostics` : instantané périodique à fréquence limitée (au plus toutes les 2 s si connecté, suspendu pendant l'audio actif).

## 5. Codes d'erreur normalisés

`INVALID_JSON`, `LINE_TOO_LONG`, `UNSUPPORTED_VERSION`, `UNKNOWN_COMMAND`, `INVALID_CONFIG`, `INVALID_VOLUME`, `INVALID_PROVIDER`, `MISSING_API_KEY`, `WIFI_DISCONNECTED`, `BUSY`, `STORAGE_FAILED`, `NO_SAVED_CONFIG`, `EMPTY_TEXT`, `VOICE_ERROR`, `RECONNECT_TIMEOUT`.
