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


---

## Extensions protocole v0.4.0 (Provisioning & Identifiants)

Toutes ces commandes ne sont envoyées par l'application Web que si `get_capabilities` retourne les indicateurs correspondants (`supportsProvisioning`, `supportsWifiScan`, `supportsProviderTest`, `supportsCredentialReset`). **Aucun mot de passe ni aucune clé API n'est jamais renvoyé dans une réponse ou un événement.**

| Commande | Paramètres (`data`) | Comportement |
| :--- | :--- | :--- |
| `get_setup_status` | — | Retourne `setupRequired`, `setupCompleted`, `setupState`, `usbConfigAuthorized`, `wifiConfigured`, `wifiSsid`, `wifiConnected`, `geminiKeyAvailable`, `openaiKeyAvailable`. |
| `scan_wifi` | — | Lance un scan Wi-Fi 2,4 GHz asynchrone ; émet l'événement `wifi_scan_result` (`networks[]`). |
| `test_wifi` | `{ ssid, password }` | Teste la connexion Wi-Fi et l'accès Internet sans enregistrer ; restaure le Wi-Fi précédent ; émet `wifi_test_result`. |
| `configure_wifi` | `{ ssid, password, keepExistingPassword? }` | Exige autorisation physique USB ; teste puis enregistre en NVS `vkcreds` si valide (repli automatique si échec) ; émet `wifi_test_result`. |
| `test_provider` | `{ provider, apiKey? }` | Vérifie par HTTPS (tâche FreeRTOS) la clé fournie ou enregistrée ; émet `provider_test_result` (`OK`, `AUTH_REJECTED`, `QUOTA_EXCEEDED`, `NETWORK_ERROR`). |
| `configure_provider` | `{ provider, apiKey }` | Exige autorisation physique USB ; vérifie par HTTPS puis enregistre en NVS `vkcreds` sans affecter l'autre fournisseur ; émet `provider_test_result`. |
| `clear_provider` | `{ provider }` | Exige autorisation physique USB ; supprime uniquement la clé du fournisseur indiqué. |
| `clear_credentials` | `{ includeConfig?: bool }` | Exige autorisation physique USB ; supprime Wi-Fi et clés API (et réinitialise `vkstudio` si `includeConfig: true`). |
| `restart_device` | — | Programme un redémarrage propre du CoreS3 (`350 ms`). |

`hello` inclut désormais également `deviceId` (identifiant matériel eFuse), `buildVariant` (`generic` ou `personal`) et `setupRequired`.
