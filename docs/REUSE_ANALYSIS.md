# Analyse de réutilisation — VoiceKit-Studio v0.1.0

## 1. Dépôts et sources analysés

| Projet | Emplacement / Référence | Version / État | Accessibilité |
| :--- | :--- | :--- | :--- |
| **VoiceKit** | `calmtechnology-ch/VoiceKit` (local `Antigravity-5/VoiceKit`) | `v0.6.7.2` (`487d022`) | Accessible |
| **VoiceGUI-Lab** | `calmtechnology-ch/VoiceGUI-Lab` (local `Antigravity-5.1/VoiceGUI-Lab`) | `v0.2.0` | Accessible |
| **VoiceLab** | Local `Antigravity-5/VoiceLab` | `v0.4.x` | Accessible |
| **VoiceKit-SmartUI** | Local `Antigravity-5/VoiceKit-SmartUI` | `v0.1.0.6` | Accessible |
| **VoxCore** | Local `Antigravity-5/VoxCore` | `v0.3.0` | Accessible |
| **VoiceAssistant** | Showcase dans `VoiceKit` (aucun dépôt autonome local trouvé) | Intégré à VoiceKit | Partiel (showcase VoiceKit uniquement) |

> **Version VoiceKit retenue** : `v0.6.7.2` (commit reproductible `487d022` de `https://github.com/calmtechnology-ch/VoiceKit.git`). Aucune modification n'est apportée au dépôt source `VoiceKit`.

---

## 2. Tableau d'analyse de réutilisation

| Fonctionnalité | Composant existant | API réellement disponible | Réutilisation possible | Modification nécessaire | Limitation identifiée |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Moteur vocal Gemini Live & OpenAI Realtime** | `VoiceKit` (`VoxCoreVoice`) | `begin(VoiceKitConfig)`, `update()`, `stop()`, `say()`, `askAi()`, `startListening()`, `stopListening()`, `cancelListening()`, `enableConversation(bool)`, `requestDisconnectSession()`, `resumeAutoReconnect()` | **Directe (100 %)** via `VoxCoreVoice` | Adaptateur local `VoiceController` dans VoiceKit-Studio | Pas de méthode `end()` ; `setSystemInstruction()` ne modifie pas `_config.conversationInstruction` à chaud (voir section 3). |
| **Fournisseurs IA & modèles** | `VoiceKit` (`VoiceKitConfig`, `VoxCoreVoice`) | `VoiceProviderType::GEMINI` (`models/gemini-2.5-flash-native-audio-latest`), `VoiceProviderType::OPENAI` (`gpt-realtime-2.1-mini`), `setProvider()`, `setProviderApiKey()`, `hasProviderApiKey()`, `getProviderType()` | **Directe** | Vérification de disponibilité des clés avant bascule + timeout de reconnexion dans `VoiceController` | La bascule de fournisseur nécessite une reconnexion WebSocket ; refusée si `isBusy()` ou `isConnecting()`. |
| **Profils vocaux, catalogue voix & langues** | `VoiceKit` (`VoiceProfileManager`, `VoiceSettingsDemo`) | `VoiceProfile`, `applyVoiceProfile(profile, connectIfDisconnected)`, `getProfileManager()`, 10 voix Gemini, 10 voix OpenAI, 7 langues (`fr-FR`, `fr-CH`, `en-US`, `en-GB`, `de-DE`, `it-IT`, `es-ES`), `VoiceGender`, `VoiceStyle`, `VoiceTone`, `accent` | **Directe** | Exposition JSON via commande `get_voices` et filtres UI | Pas de paramètre natif `speakingRate` / débit de parole dans `VoiceProfile` ; `style`, `tone` et `accent` sont transmis par directives textuelles `[Directives vocales]`. |
| **Test vocal TTS** | `VoiceKit` (`VoxCoreVoice::say`, `VoiceSettingsDemo`) | `say(const String& text)` | **Directe** | Commande NDJSON `test_voice` + file d'état | Refuse si `isBusy()` (politique `REJECT_IF_BUSY`) ; arrêt préalable contrôlé si demandé. |
| **Volume & test sonore** | `VoiceKit` (`VoxCoreVoice::setVolume`) + `M5Unified` | `setVolume(uint8_t 0..100)`, `getVolume()`, `M5.Speaker.tone()` | **Directe** | État `muted` local (`setVolume(0)` sans perdre le volume mémorisé) + debounce curseur côté Web | Aucune méthode native `mute()`/`unmute()` dans `VoxCoreVoice` ; gérée proprement dans `VoiceController`. |
| **Interaction Push-to-Talk 2 clics & rejet du silence** | `VoiceKit` (`VoiceInteractionController`, `VoiceCaptureValidator`, `TwoClickConversationLVGL`) | `onTalkClick()`, `triggerStop()`, `recover()`, `update()`, `setConfig(VoiceInteractionConfig)`, `onStateChanged`, `onSilenceDetected`, `onCaptureValidated`, `getAudioLevel()` | **Directe (100 %)** | Relais événements vers `SerialProtocol` et `DisplayUI` ; exposition des seuils VAD configurables | Les réglages micro réellement effectifs sont ceux de `VoiceCaptureValidator` (`speechThresholdFloorRms`, `minCaptureDurationMs`, `minSpeechDurationMs`, `minConsecutiveSpeechMs`, `micTimeoutMs`, `serverResponseTimeoutMs`). Pas de gain matériel ES7210 dynamique exposé dans l'API publique. |
| **Persistance NVS** | `VoiceGUI-Lab` (`ProjectStorage`) + `Preferences` | `Preferences::begin`, `putString`, `getString`, validation avant écriture + lecture de vérification | **Adaptation directe** | Nouveau `ConfigManager` / `ProfileManager` avec schéma JSON versionné v1, séparation RAM / NVS, et désactivation de `enableFastConnect` si nécessaire | `WiFiManager` de VoiceKit écrit dans NVS (`vk_wifi`) si `MANAGED_WIFI && enableFastConnect == true`. VoiceKit-Studio gère le Wi-Fi en mode `EXTERNAL_WIFI` (ou `enableFastConnect = false`) pour éviter toute écriture NVS involontaire. `VoiceProfileManager` n'écrit jamais en NVS sans appel explicite. |
| **Serveur Node.js local** | `VoiceGUI-Lab` (`server.js`) | Serveur HTTP natif Node.js sans dépendances externes (`http`, `fs`, `path`), `127.0.0.1:3000` | **Réutilisation directe** | Ajout du service de `/profiles/*` (profils JSON préconfigurés) et protection anti-traversée de répertoire | Aucune. |
| **Client Web Serial NDJSON** | `VoiceGUI-Lab` (`public/js/serialClient.js`) | Web Serial API, découpage lignes `\n`, gestion messages partiels, file d'envoi séquentielle, timeouts, détection débranchement, retry `hello` | **Réutilisation et extension** | Support des événements asynchrones poussés par le CoreS3 (`ev`), séparation logs firmware non-JSON vs trames NDJSON, priorité `stop` | Aucune. |
| **Protocole série embarqué** | `VoiceGUI-Lab` (`serial_protocol.h/.cpp`) | Lecture non bloquante `poll()`, buffer ligne borné, `ArduinoJson` v7 | **Réutilisation et extension** | Ajout des commandes VoiceKit-Studio (`hello`, `get_capabilities`, `get_status`, `get_config`, `apply_config`, `save_config`, `restore_config`, `get_voices`, `test_voice`, `test_tone`, `start_capture`, `finish_capture`, `stop`, `get_diagnostics`, `reset_defaults`) et événements asynchrones | Séparation indispensable entre logs `Serial` émis par `VoiceKit` et trames NDJSON (`\n{"v":1,...}\n`). |
| **Diagnostics & métriques** | `VoiceLab` (`MetricsCollector`) + `VoiceKit` (`VoiceLatencyMetrics`, `ConnectionMetrics`) | `esp_get_free_heap_size()`, `esp_get_minimum_free_heap_size()`, `heap_caps_get_largest_free_block()`, `heap_caps_get_free_size(MALLOC_CAP_DMA)`, `heap_caps_get_free_size(MALLOC_CAP_SPIRAM)`, `uxTaskGetNumberOfTasks()`, `getConnectionMetrics()`, `getLatencyMetrics()` | **Adaptation directe** | Module `Diagnostics` mesurant aussi la durée moyenne de `voice.update()` et limitant la fréquence d'envoi | Aucune conservation automatique des transcriptions. |
| **Affichage tactile CoreS3** | `M5Unified` / `M5GFX` (orientation native `setRotation(0)`, 320×240) | `M5.Display`, `M5.Touch` | **Directe sans LVGL** | `DisplayUI` natif M5GFX (état, Wi-Fi, fournisseur, voix, volume, bouton central dynamique, bouton STOP) | Évite la surcharge SRAM/Flash de LVGL 9 tout en offrant un rendu fluide 320×240 et une réactivité tactile immédiate. |
| **Secrets & sécurité** | `VoiceKit` (`secrets.example.h`) | `#define WIFI_SSID`, `WIFI_PASSWORD`, `GEMINI_API_KEY`, `OPENAI_API_KEY` | **Directe** | Préservation de `secrets.h` local, exposition uniquement de booléens (`configured`/`available`) | Aucune clé API transmise au navigateur ni stockée en NVS. |

---

## 3. Limitations de VoiceKit v0.6.7.2 documentées

1. **Modification à chaud de `conversationInstruction`** :
   - Dans `VoxCoreVoice.cpp`, `setSystemInstruction(const String&)` met à jour `_config.systemInstruction` (utilisé hors mode conversation), mais n'expose pas de méthode `setConversationInstruction()` pour modifier `_config.conversationInstruction` après `begin()`.
   - **Stratégie VoiceKit-Studio (adaptateur local sans modifier VoiceKit)** :
     - Au démarrage (`setup()`), `ConfigManager` charge la configuration persistée **avant** `voice.begin(cfg)` et injecte les instructions système construites dans `cfg.conversationInstruction` et `cfg.systemInstruction`.
     - À chaud (`apply_config`), `VoiceController` met à jour `voice.setSystemInstruction(...)`, conserve la nouvelle instruction en RAM/NVS et signale explicitement au navigateur (`promptRequiresReboot: true` si la session conversationnelle est active) qu'un redémarrage du CoreS3 après sauvegarde est nécessaire pour que les nouvelles instructions conversationnelles soient prises en compte par `VoxCoreVoice::begin()` — tout en affichant dans l'interface les instructions finales effectivement construites.
2. **Absence de `speakingRate` natif** :
   - `VoiceProfile` ne dispose pas de champ de débit de parole. L'interface Web ne propose pas de curseur factice ; seules les options réelles (`language`, `voice`, `style`, `tone`, `accent`) sont exposées, avec distinction claire entre paramètres natifs du fournisseur (`provider`, `voice`) et directives textuelles (`language`, `style`, `tone`, `accent`).
3. **Absence de `mute()` natif** :
   - Géré localement dans `VoiceController` en appelant `voice.setVolume(0)` tout en conservant la valeur de volume configurée pour la restauration lors du démutage.
4. **Absence de réglage dynamique de gain micro ES7210** :
   - L'API publique de `VoiceKit` ne permet pas de modifier le gain PGA matériel de l'ES7210 à la volée. La page Audio expose uniquement les paramètres réellement effectifs de `VoiceCaptureValidator` et `VoiceInteractionController` (seuil RMS plancher, durée minimale de parole, durée minimale de capture, durée maximale d'enregistrement, niveau RMS temps réel et indicateur de saturation).
5. **Logs `Serial` internes de VoiceKit** :
   - `VoiceKit` émet des lignes de trace texte `[VoiceKit] ...` sur `Serial`. Le protocole NDJSON encadre chaque trame par `\n` et le client Web sépare strictement les trames JSON valides (`v === 1`) des lignes de log texte.
