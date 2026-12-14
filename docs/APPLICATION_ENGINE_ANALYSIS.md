# Analyse préalable — Moteur d'applications VoiceKit Studio v0.7.0

## 1. Contexte et objectifs

La version stable de référence est composée de :
- **VoiceKit Studio** : `v0.6.1` (Local Edition `server.js` + Web Edition statique `dist-web/`)
- **Firmware CoreS3** : `v0.4.1` (générique sans secrets, bilingue FR/EN, NVS `vkstudio` + `vkcreds`)
- **Bibliothèque VoiceKit** : `v0.6.7.2` (Gemini Live & OpenAI Realtime, TTS/STT/Conversation, VAD)

L'objectif de la **v0.7.0 (« Application Engine »)** et du **firmware v0.5.0** est de faire évoluer VoiceKit Studio vers une plateforme multi-applications sans programmation ni recompilation pour l'utilisateur final, tout en préservant intégralement les fonctionnalités et la stabilité de la `v0.6.1`.

---

## 2. Inventaire des composants existants réutilisables

### 2.1 Côté VoiceKit Studio (`public/`)

| Composant | Rôle actuel | Réutilisation en v0.7.0 |
| :--- | :--- | :--- |
| `public/js/app.js` | Orchestrateur central, état global, événements USB | Intégration de la vue `Applications`, état `activeApplication`, gestionnaire de transfert fragmenté et événements applicatifs |
| `public/js/views/viewRouter.js` | Routage 4 états (`accueil`, `configuration`, `studio`, `cores3`) | Ajout de `APP_VIEWS.APPLICATIONS` (`applications`) dans la navigation connectée (`Applications \| Mon assistant \| Mon CoreS3`) |
| `public/js/simple/sentenceRenderer.js` | Moteur générique de phrases interactives DOM pur (zéro `innerHTML`) | Réutilisation directe pour la configuration interactive du Quiz (thème, nombre de questions, langue, voix, correction, ordre) |
| `public/js/simple/fieldEditor.js` | Dialogue d'édition des paramètres interactifs | Réutilisation directe pour éditer les champs du Quiz |
| `public/js/serialClient.js` | Transport Web Serial NDJSON v1, découpage 128 octets, timeouts adaptés | Réutilisation directe pour les commandes applicatives et le transfert fragmenté |
| `public/js/language.js` & `public/js/english.js` | Traduction dynamique FR/EN par `MutationObserver` | Extension du dictionnaire `english.js` pour l'onglet Applications et la configuration du Quiz |
| `public/js/diagnostics.js` | Collecte métriques temps réel et journaux filtrés | Extension pour afficher l'application active et les métriques du moteur d'applications |
| `public/css/simple-mode.css` | Identité visuelle sombre (`#0b161b`), accent `#e1ff67`, verre translucide | Conservation stricte des jetons CSS et ajout des styles pour la bibliothèque de cartes et la configuration du Quiz |
| `tools/build-web.mjs` & `tools/verify-web.mjs` | Build statique `dist-web/` sans secret et vérification CSP/SHA-256 | Validation automatique des fichiers JSON d'applications dans `public/apps/` (zéro secret, schéma valide) |

### 2.2 Côté Firmware CoreS3 (`firmware/`)

| Composant | Rôle actuel | Réutilisation en v0.7.0 / Firmware v0.5.0 |
| :--- | :--- | :--- |
| `VoiceController` | Adaptateur VoiceKit v0.6.7.2 (Gemini/OpenAI, PTT, `say()`, `stop()`, volume) | Réutilisation directe pour l'Assistant personnel et exposition de `speakText()` / `stop()` pour le TTS du Quiz |
| `DisplayUI` | Rendu M5GFX natif 320×240 (`setRotation(0)`), anti-rebond tactile, écrans Setup/USB | Conservation intégrale pour Setup/USB et Assistant personnel ; délégation du rendu/tactile au moteur d'applications lorsqu'une autre application est active |
| `ConfigManager` & `ProfileManager` | Persistance NVS `vkstudio` de la configuration de l'assistant | Conservation intégrale sans aucune modification de format (compatibilité ascendante totale) |
| `CredentialsManager` & `SetupManager` | Persistance NVS `vkcreds` (Wi-Fi + clés API), autorisation tactile USB | Conservation intégrale, séparation stricte entre identifiants et données applicatives |
| `SerialProtocol` | Parseur NDJSON v1 non bloquant (4096 octets/ligne) | Extension par nouvelles commandes applicatives et transfert fragmenté avec contrôle CRC32 |
| `Diagnostics` | Heap interne, min heap, DMA, PSRAM, tâches, latence, temps `voice.update()` | Ajout des métriques du moteur d'applications (app active, durée chargement, durée changement, compteur de changements, durée boucle principale) |

---

## 3. Examen des projets frères CalmTechnology

Conformément au cahier des charges, les projets suivants ont été étudiés à titre de référence sans importation automatique :

- **VoiceKit (`v0.6.7.2`)** : inspecté directement dans `firmware/.pio/libdeps/`. Fournit `VoxCoreVoice::say(text)` pour la synthèse vocale non bloquante, `VoxCoreVoice::stop()` pour l'interruption immédiate, et `VoiceInteractionController` pour le Push-to-Talk. Les capacités actuelles de `v0.6.7.2` sont suffisantes : **aucune mise à jour de la bibliothèque VoiceKit n'est nécessaire**.
- **CoreS3-Experimenter** : inspecté localement. L'approche « JSON déclaratif → Validateur → Moteur déterministe → Stockage persistant → Vue dédiée » est directement transposable au moteur d'applications de VoiceKit Studio.
- **LVGL-Runtime / VoiceCommands** : concepts de séparation moteur/UI et de commandes structurées retenus comme principes directeurs. Conformément aux contraintes v0.7.0, **aucune migration vers LVGL** n'est introduite dans cette version (conservation de M5GFX natif 320×240).

---

## 4. Étude technique des points critiques

### 4.1 Stockage et persistance autonome (NVS vs LittleFS)

Le fichier `firmware/platformio.ini` utilise déjà `board_build.partitions = default_16MB.csv`.
Cette table de partitions standard ESP32-S3 16 Mo contient :
- `nvs` (`20 Ko`) : déjà utilisé par `vkstudio` (config assistant) et `vkcreds` (Wi-Fi + clés API). Les valeurs NVS sont limitées en pratique à ~3,5 Ko par clé.
- `spiffs` (`~3,375 Mo`) : partition de données prête à l'emploi pour **LittleFS** (`LittleFS.begin(true)`), **sans aucune modification de la table de partitions**.

**Décision d'architecture** :
- Ne pas modifier `default_16MB.csv` (préservation garantie des réglages `vkstudio` et `vkcreds` lors de la mise à jour v0.4.1 → v0.5.0).
- Utiliser **LittleFS** (`/vkapps/active_app.json` et `/vkapps/meta.json`) pour stocker l'application active, sa configuration et ses données (ex. questions du quiz), avec une taille maximale documentée de **32 Ko** par définition JSON.
- Conserver une séparation stricte : `vkcreds` (identifiants), `vkstudio` (réglages VoiceKit/assistant), `/vkapps/` (applications).
- En cas de fichier absent, invalide ou corrompu au démarrage : repli automatique et sûr sur `personal-assistant`.

### 4.2 Transfert USB fragmenté

La limite NDJSON par ligne du firmware est de `4096` octets (`kMaxSerialLineLength`). Un quiz bilingue de 5 à 15 questions représente entre `2,5 Ko` et `12 Ko` de JSON.

**Décision d'architecture** :
- Conserver les commandes directes (`validate_application`, `preview_application`, `activate_application`) pour les payloads compacts (`<= 3000` octets, ex. `personal-assistant`).
- Ajouter un mécanisme générique de transfert fragmenté NDJSON (`app_transfer_begin`, `app_transfer_chunk`, `app_transfer_commit`, `app_transfer_abort`) :
  - Découpage en blocs de `1200` octets bruts (trame NDJSON `< 2800` octets).
  - Accusé de réception explicite par bloc (`index`, `receivedBytes`).
  - Vérification d'intégrité **CRC32** complète avant parsing et validation du schéma.
  - Expiration automatique (`10 s` sans bloc) et nettoyage sur déconnexion ou annulation.
  - **Isolation transactionnelle** : l'application active n'est jamais modifiée tant que le transfert, le CRC32, le schéma JSON et les capacités n'ont pas été intégralement validés.

### 4.3 Lecture vocale (TTS) et réponse orale A/B/C (STT) pour le Quiz

- **Lecture vocale (TTS)** : **Activée et fiable**. `VoiceController::speakText(text)` réutilise `VoxCoreVoice::say(text)` lorsque le Wi-Fi et la session IA sont prêts. La lecture est strictement non bloquante, interruptible instantanément par le bouton `STOP` tactile ou la commande USB `stop`. Si le Wi-Fi ou la clé API sont absents/indisponibles, le quiz continue de fonctionner à 100 % en mode tactile sans erreur bloquante.
- **Réponse orale A / B / C (STT)** : **Volontairement non activée en v0.7.0** (capacité déclarée en `optionalCapabilities: ["tts", "stt"]`).
  - *Limitations constatées sur VoiceKit v0.6.7.2* :
    1. Le firmware démarre en mode conversationnel bidirectionnel (`enableConversation = true`). Basculer vers le mode STT unitaire (`enableConversation(false)`) impose une reconnexion WebSocket complète (1 à 3 s de latence + risque d'échec réseau).
    2. En mode conversationnel actif, une réponse orale « A » ou « B » déclenche une réponse parlée complète du modèle IA au lieu d'une simple transcription structurée.
    3. Les phonèmes isolés (« A », « B », « C ») présentent un taux d'ambiguïté élevé en reconnaissance vocale cloud (confusions « B » / « P » / « D », « C » / « c'est » / « ses »), ce qui compromettrait la fiabilité déterministe du quiz.
  - *Conclusion* : le quiz s'appuie sur le tactile déterministe + lecture vocale TTS optionnelle. La réponse orale pourra être ajoutée ultérieurement via un mode STT dédié ou une détection locale de mots-clés.

### 4.4 Compatibilité ascendante avec le firmware v0.4.1

- Le firmware `v0.5.0` annonce dans `get_capabilities` :
  - `supportsApplications: true`
  - `applicationEngineVersion: 1`
  - `maxApplicationBytes: 32768`
  - `hardwareCapabilities: ["display", "touch", "microphone", "speaker", "storage"]`
- Lorsqu'un CoreS3 en firmware `v0.4.1` est connecté :
  - `capabilities.supportsApplications` est absent (`false`).
  - Studio n'envoie aucune commande applicative au CoreS3.
  - Toutes les fonctions de l'Assistant personnel v0.6.1 restent 100 % opérationnelles.
  - L'onglet **Applications** affiche clairement que la mise à jour vers le firmware `v0.5.0` est requise pour installer des applications (avec un bouton manuel vers la fenêtre de mise à jour, sans jamais lancer de flashage automatique).

---

## 5. Architecture cible retenue

```
VoiceKit Studio (Navigateur — Web & Local v0.7.0)
├── public/apps/interactive-quiz.json       (Définition JSON + banque de questions FR/EN)
├── public/js/apps/
│   ├── applicationSchema.js                (Validation stricte, zéro secret, capacités, CRC32)
│   ├── applicationRegistry.js              (Catalogue réel : Assistant personnel + Quiz interactif)
│   ├── quizConfig.js                       (Configuration interactive, tirage sans répétition, génération JSON)
│   └── applicationTransfer.js              (Transfert direct / fragmenté USB NDJSON + annulation)
└── public/js/views/
    └── applicationsView.js                 (Bibliothèque de cartes + configurateur Quiz)

Firmware CoreS3 (C++17 / ESP32-S3 — v0.5.0)
├── firmware/include/ & src/
│   ├── ApplicationTypes.h                  (Capacités matérielles, schéma v1, statuts, métriques)
│   ├── ApplicationValidator.h/.cpp         (Validation JSON, bornes, rejet secrets, capacités)
│   ├── ApplicationStorage.h/.cpp           (Persistance LittleFS /vkapps/, fallback sûr)
│   ├── ApplicationBase.h                   (Cycle de vie commun : load/start/update/handleEvent/stop)
│   ├── AssistantApplication.h/.cpp         (Application native par défaut enveloppant DisplayUI + VoiceController)
│   ├── QuizEngine.h/.cpp                   (Moteur déterministe pur : état, score, progression, tirage aléatoire)
│   ├── QuizView.h/.cpp                     (4 écrans M5GFX 320×240 FR/EN, anti-rebond, STOP TTS)
│   ├── QuizApplication.h/.cpp              (Orchestration QuizEngine + QuizView + TTS VoiceController)
│   └── ApplicationManager.h/.cpp           (Registre, preview temporaire, activate persistant, restore, transfert CRC32)
```

Cette séparation garantit :
- Aucune duplication des banques de questions dans le firmware.
- Zéro moteur JS/Python embarqué, zéro exécution de code arbitraire.
- Indépendance matérielle progressive via `hardwareCapabilities` (préparant Pyramid Voice, AtomS3R et autres ESP32-S3).
- Zéro régression sur l'Assistant personnel v0.6.1.
