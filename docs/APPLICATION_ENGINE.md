# Moteur d'applications embarqué — VoiceKit Studio v0.7.0 / Firmware v0.5.0

## 1. Séparation des responsabilités

L'architecture de VoiceKit Studio `v0.7.0` sépare strictement cinq couches :

1. **VoiceKit (`v0.6.7.2`)** — Gestion des fournisseurs IA (Gemini Live / OpenAI Realtime), microphone ES7210, haut-parleur AW88298 et conversations vocales.
2. **Application Engine (`ApplicationManager`, `ApplicationValidator`, `ApplicationStorage`, `ApplicationBase`)** — Gestion du cycle de vie (`load`, `start`, `update`, `handleEvent`, `stop`), des transferts USB fragmentés (CRC32), de la persistance LittleFS et des métriques.
3. **Application Definition (`public/apps/*.json`)** — Description JSON déclarative et versionnée (`schemaVersion: 1`), sans code exécutable ni secret.
4. **Application UI (`DisplayUI`, `QuizView`)** — Affichage 320×240 paysage (`setRotation(0)`) et interactions tactiles non bloquantes propres à chaque application.
5. **VoiceKit Studio (`public/`)** — Bibliothèque d'applications, configuration interactive par phrases naturelles, transfert USB, essai temporaire et activation persistante.

---

## 2. Cycle de vie des applications embarquées

Chaque application hérite de `ApplicationBase` (`firmware/include/ApplicationBase.h`) :

- `load(rawJson)` : valide et charge la définition déclarative en RAM sans perturber l'application active.
- `start()` : initialise la vue et démarre l'exécution autonome.
- `update()` : appelée à chaque tour de `loop()` de manière **strictement non bloquante** (préserve `VoiceKit.update()`, Web Serial, Wi-Fi et diagnostics).
- `handleEvent(ev)` : reçoit les événements transversaux (`STOP_REQUESTED`, etc.).
- `stop()` : arrête proprement tout audio en cours et libère l'état actif.

Les priorités matérielles restent strictement garanties :
- `stop` interrompt immédiatement toute lecture TTS ou capture micro.
- Les écrans d'autorisation USB et de configuration initiale (`SetupManager`) conservent la priorité absolue sur toute application.

---

## 3. Applications intégrées en v0.7.0

### 3.1 Assistant personnel (`personal-assistant`)
- Application native par défaut au premier démarrage ou après repli sûr.
- Conserve 100 % des fonctionnalités `v0.6.1` / firmware `v0.4.1` (Gemini & OpenAI, profils, voix, préécoute, sauvegarde automatique, diagnostics, Wi-Fi/clés API).

### 3.2 Quiz interactif (`interactive-quiz`)
- **Moteur déterministe (`QuizEngine`)** : gère les questions, le tirage aléatoire sans répétition (`esp_random()` / Fisher-Yates), le score et la progression. L'IA ne calcule jamais le score.
- **Interface 320×240 (`QuizView`)** : 4 écrans bilingues FR/EN (Accueil, Question avec boutons A/B/C, Résultat, Fin de partie + consultation des corrections) avec retour direct vers l'Assistant personnel.
- **Fonctionnement hors ligne** : 100 % fonctionnel par écran tactile sans Wi-Fi ni clé API.
- **Lecture vocale TTS** : réutilise `VoiceController::speakText()` (`VoxCoreVoice::say()`) de manière non bloquante lorsque le Wi-Fi et la session IA sont disponibles, avec bouton `STOP` permanent pendant la lecture.
- **Limitation documentée (réponse orale A/B/C)** : la reconnaissance vocale de lettres isolées via STT cloud n'est pas activée en `v0.7.0` (latence de bascule de mode conversationnel → STT unitaire et ambiguïté phonétique sur A/B/C). Le champ `optionalCapabilities: ["tts", "stt"]` prépare son ajout ultérieur.

---

## 4. Persistance autonome et sécurité

- **Stockage** : `LittleFS` sur la partition `spiffs` existante de `default_16MB.csv` (`/vkapps/active_app.json` + `/vkapps/meta.json` avec somme CRC32). Aucune modification de partitionnement.
- **Isolation** : séparation stricte entre `vkcreds` (NVS : Wi-Fi & clés API), `vkstudio` (NVS : réglages VoiceKit) et `/vkapps/` (LittleFS : application active).
- **Repli sûr** : un fichier absent, invalide ou corrompu au démarrage entraîne un retour automatique sur `personal-assistant`.

---

## 5. Généralisation matérielle future

Les capacités matérielles sont abstraites dans `HardwareCapabilities` (`display`, `touch`, `microphone`, `speaker`, `buttons`, `leds`, `storage`, `sensors`). Le CoreS3 annonce `["display", "touch", "microphone", "speaker", "storage"]`. Cette abstraction prépare l'extension vers Pyramid Voice, AtomS3R et d'autres cartes ESP32-S3 sans modifier le format JSON ni l'architecture générale de Studio.
