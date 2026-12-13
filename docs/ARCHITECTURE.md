# Architecture — VoiceKit-Studio v0.6.0 (Local Edition & Web Edition)

## 0. Évolution v0.6.0 — Double distribution à partir d'un seul code source

Depuis la `v0.6.0`, la même base applicative (`public/`) produit deux modes de distribution sans duplication :
- **Local Edition (`server.js` / `start.bat`)** : sert `public/`, `profiles/`, `firmware-packages/generic/` et `node_modules/esptool-js/bundle.js` sur `http://127.0.0.1:3000`.
- **Web Edition (`dist-web/` généré par `npm run build:web`)** : distribution statique autonome hébergeable en HTTPS (GitHub Pages sous `/VoiceKit-Studio/`, sous-répertoire quelconque ou domaine racine) sans exécution de `server.js`.
  - `public/js/platform/resourceResolver.js` résout les catalogues (`data/profiles.json`, `data/firmware-catalog.json`), les binaires génériques et `vendor/esptool-js/bundle.js` relativement à `document.baseURI` selon `<meta name="voicekit-runtime" content="local|web">`.
  - `public/js/platform/browserCapabilities.js` contrôle `window.isSecureContext` et `navigator.serial` (`getPorts`, `requestPort`).
  - `public/js/views/infoDialog.js` fournit les fenêtres *Confidentialité* et *Aide connexion USB*.
  - `tools/build-web.mjs`, `tools/preview-web.mjs` et `tools/verify-web.mjs` assurent la génération reproductible, la prévisualisation strictement statique et la vérification d'intégrité/sécurité.

## 1. Vue d'ensemble

VoiceKit-Studio est composé de deux sous-systèmes indépendants communiquant en local par **USB (Web Serial API)** au format **NDJSON** :

```
+---------------------------------------+         USB CDC (115200 bauds, NDJSON)         +-------------------------------------------+
|       Navigateur Chrome (PC)          | <============================================> |         M5Stack CoreS3 (ESP32-S3)           |
|                                       |                                                |                                           |
|  public/index.html + css + js/        |   Commandes JSON (hello, apply_config, ...)    |  SerialProtocol (non bloquant)            |
|   - app.js (orchestration & état)     |   Réponses JSON  ({v, id, ok, ...})            |  ConfigManager  (RAM + NVS Preferences)   |
|   - serialClient.js (Web Serial)      |   Événements     ({v, ev, data})               |  ProfileManager (validation & schéma v1)  |
|   - configuration.js (états & diff)   |                                                |  VoiceController (adaptateur VoiceKit)    |
|   - profiles.js (6 profils + local)   |                                                |  Diagnostics    (heap, PSRAM, latence)    |
|   - diagnostics.js (métriques & logs) |                                                |  DisplayUI      (M5GFX 320x240 tactile)   |
|   - ui.js (vues + CoreS3 live)        |                                                |                                           |
+---------------------------------------+                                                |  VoiceKit v0.6.7.2 (VoxCoreVoice +        |
                  ^                                                                      |  VoiceInteractionController + VAD)        |
                  | HTTP local (127.0.0.1:3000)                                          +-------------------------------------------+
                  v                                                                                           |
+---------------------------------------+                                                                     | Wi-Fi + TLS (WSS)
|       server.js (Node.js natif)       |                                                                     v
|  Sert public/ et profiles/ sans CDN   |                                                [ Google Gemini Live / OpenAI Realtime ]
+---------------------------------------+
```

## 2. Firmware CoreS3 (`firmware/`)

- **`main.cpp`** : Point d'entrée minimal. Initialise `M5.begin()`, `DisplayUI`, `ConfigManager` (restauration NVS avant `voice.begin()`), le Wi-Fi en mode `EXTERNAL_WIFI` (évite les écritures NVS automatiques de FastConnect), `VoiceController`, `SerialProtocol` et `Diagnostics`. La boucle `loop()` reste strictement non bloquante et priorise `voiceController.update()`.
- **`AppConfig.h` / `Version.h`** : Constantes de version (`0.1.0`), limites de protocole, structure `StudioConfig` (schéma v1) et valeurs par défaut sécurisées.
- **`ConfigManager.cpp`** : Gère les deux états embarqués distincts :
  - **Configuration active en RAM** (`activeConfig_`), modifiée par `apply_config` sans écriture flash.
  - **Configuration durable en NVS** (`Preferences`, namespace `vkstudio`), écrite uniquement sur `save_config` avec validation préalable, vérification par relecture, et protection contre les écritures identiques répétées.
- **`ProfileManager.cpp`** : Sérialisation/désérialisation JSON (`ArduinoJson` v7), validation stricte des types, bornes et versions de schéma, construction des instructions système finales (combinant identité, rôle, ton, longueur et instructions utilisateur), et garantie d'absence de secrets.
- **`VoiceController.cpp`** : Adaptateur local autour de `VoxCoreVoice` et `VoiceInteractionController` (VoiceKit v0.6.7.2) :
  - Pilote la connexion Wi-Fi externe + synchronisation SNTP.
  - Pilote le Push-to-Talk à 2 clics avec rejet local du silence (`VoiceCaptureValidator`).
  - Gère le changement de fournisseur (`GEMINI` ↔ `OPENAI`) et de voix (`applyVoiceProfile`) avec délai maximal de reconnexion et retour propre en cas d'échec.
  - Gère le volume (0–100 %), le mode muet local, le test sonore (`M5.Speaker.tone`) et le test TTS (`say`).
  - Garantit la priorité immédiate de `STOP`.
- **`SerialProtocol.cpp`** : Parseur NDJSON non bloquant (ligne max 4096 octets), réponses explicites par `id`, émission d'événements asynchrones (`ev`) encadrés par `\n` pour isoler le protocole des logs internes de VoiceKit.
- **`Diagnostics.cpp`** : Collecte réelle sans simulation : RAM interne libre, minimum libre, plus grand bloc contigu, DMA libre, PSRAM libre, nombre de tâches FreeRTOS, RSSI Wi-Fi, durée moyenne de `voice.update()`, reconnexions, erreurs et latence de réponse mesurée par VoiceKit.
- **`DisplayUI.cpp`** : Interface autonome 320×240 en mode paysage natif (`M5.Display.setRotation(0)`). Fonctionne avec ou sans câble USB connecté. Bouton central adaptatif (`PARLER` / `TERMINER` / `STOP`) + bouton `STOP` dédié.

## 3. Application Web (`server.js` + `public/`)

- **`server.js`** : Serveur HTTP Node.js pur (aucun CDN), écoute sur `127.0.0.1:3000`, sert `public/`, `profiles/`, `/api/profiles`, `/api/firmware/official` et le bundle local `/vendor/esptool-js/bundle.js`.
- **Interface unique à phrases interactives** (`app.js`, `configSyncController.js`, `serialClient.js`, `configuration.js`, `voicePreview.js`, `profiles.js`, `diagnostics.js`, `public/js/simple/*`, `public/css/simple-mode.css`) :
  - 7 onglets (`Conversation`, `Personnalité`, `Écoute`, `Audio`, `Actions`, `Connexion`, `Avancé`) et panneau **CoreS3 en direct**.
  - Application automatique des modifications compatibles en RAM via `configSyncController.js` (sans écriture NVS automatique).
- **Flasheur Web chargé à la demande (`public/js/firmware/*` + `public/css/firmware.css`)** :
  - `serialPortCoordinator.js` assure le verrouillage exclusif du port Web Serial entre VoiceKit Studio et `esptool-js`.
  - Validation complète du manifeste, des plages mémoire et des empreintes SHA-256 avant toute écriture flash.
- **Séparation des 3 états de configuration** :
  1. `draftConfig` : en cours d'édition dans le navigateur.
  2. `appliedConfig` : appliquée automatiquement en RAM sur le CoreS3.
  3. `savedConfig` : enregistrée durablement en NVS sur le CoreS3 (uniquement sur clic **Enregistrer**).

## 4. Contraintes respectées

- **Aucune simulation** : toutes les actions vocales et métriques proviennent exclusivement du CoreS3 physique.
- **Zéro secret exposé** : `secrets.h` reste uniquement dans le firmware ; seuls des booléens de disponibilité sont transmis.
- **Autonomie complète** : le CoreS3 fonctionne sur batterie et Wi-Fi après déconnexion USB.


---

## Évolutions v0.4.0 — Easy Installation & Configuration

- **Firmware générique (`v0.4.0`, env `m5stack-cores3-generic`)** : ajout de `CredentialsManager` (namespace NVS `vkcreds`) et `SetupManager` (Wi-Fi externe `WiFi.persistent(false)`, scan 2,4 GHz asynchrone, test Wi-Fi avec rollback, test HTTPS Gemini/OpenAI sur tâche FreeRTOS dédiée, autorisation physique tactile sur écran 320×240).
- **Synchronisation (`public/js/sync/`)** : `configComparison.js`, `configMerge.js` (matrice 8 cas + fusion contrôlée 3-voies), `configConflictDialog.js`.
- **Catalogue firmware (`public/js/firmware/`)** : `firmwareCatalog.js`, `firmwareReleaseManager.js`, détection automatique sur `/api/firmware/catalog` (jamais de binaires personnels).

---

## Évolutions v0.5.0 — Simplicité

- **Routeur d'état 3 vues (`public/js/views/viewRouter.js`)** : détermine automatiquement la vue active (`accueil`, `configuration`, `studio`) et les cas de détection matérielle (`CAS A` à `CAS E`) à partir de l'état réel du CoreS3.
- **Vues dédiées (`public/js/views/`)** :
  - `homeView.js` : vue **Accueil** épurée avec une seule action principale (`Connecter mon CoreS3`), gestion des cas d'erreur sans flashage automatique.
  - `setupView.js` : page unique de **Configuration** progressive (Wi-Fi → Service IA → *Votre assistant est prêt !*), reprise automatique après autorisation USB tactile, remplacement de l'ancien assistant modal 5 étapes.
  - `studioView.js` : vue **Studio** centrée sur les phrases interactives, le bouton principal `PARLER / TERMINER / ANNULER / STOP`, l'aperçu compact du CoreS3 et le statut de sauvegarde automatique discret.
  - `advancedSettingsDialog.js` : fenêtre **Paramètres avancés (`⚙`)** regroupant Connexion, Assistants et profils, Maintenance, Diagnostic et Réinitialisation.
- **Sauvegarde automatique (`public/js/configSyncController.js`)** : enchaîne `apply_config` (RAM) puis `save_config` (NVS) après une temporisation de 2 s, uniquement si les valeurs ont changé, avec protection contre les appels concurrents, les réponses tardives et les conversations actives.
- **Messages utilisateur (`public/js/errors/userMessages.js`)** : traduction des erreurs série, Wi-Fi, IA (auth / quota / réseau / indisponibilité) et voix en messages compréhensibles, réparables et sans fuite de secrets.
- **Firmware inchangé** : la v0.5.0 s'appuie intégralement sur le firmware `v0.4.0`, le protocole NDJSON v1 et `VoiceKit v0.6.7.2` sans nécessiter de reflashage.

---

## Évolutions v0.5.1 — Interface unifiée

- **En-tête à navigation horizontale intégrée (`public/index.html`, `public/js/app.js`, `public/js/views/viewRouter.js`)** : deux vues connectées **Mon assistant** (`studioView.js`, disposition 2 colonnes 60 % / 40 %) et **Mon CoreS3** (`deviceView.js`, remplaçant la fenêtre modale Paramètres avancés par 3 groupes principaux et 3 accordéons techniques fermés par défaut).

---

## Évolutions v0.5.2 — Connexion intelligente

- **Gestionnaire centralisé (`public/js/serial/autoConnectManager.js`)** :
  - Machine à états explicite : `IDLE`, `SEARCHING`, `WAITING_FOR_PERMISSION`, `CONNECTING`, `IDENTIFYING`, `LOADING_CONFIGURATION`, `CONNECTED`, `MANUALLY_DISCONNECTED`, `PORT_BUSY`, `FLASHING`, `ERROR`.
  - Exploite `navigator.serial.getPorts()` au démarrage (jamais `requestPort()` sans clic utilisateur) ainsi que les événements `connect` et `disconnect` pour le branchement à chaud et la reconnexion automatique.
  - Protections par jeton de génération (`attemptGeneration`), verrou anti-concurrence (`connectInFlight`), enregistrement unique des écouteurs USB, distinction explicite des motifs de déconnexion (`manual`, `unplugged`, `transport_error`, `device_reboot`, `flasher`) et suspension stricte via `SerialPortCoordinator` pendant le flashage.
- **Sonde d'identification en lecture seule (`serialClient.probePort`)** :
  - Réutilise le protocole NDJSON v1 existant (`hello` uniquement) pour distinguer plusieurs ports autorisés sans jamais envoyer de commande de configuration avant identification du firmware `VoiceKit-Studio`.
- **Persistance non sensible (`public/js/serial/knownDevicesStore.js`)** :
  - Stocke uniquement `deviceId`, `usbVendorId`, `usbProductId`, `assistantName`, `provider`, `firmwareVersion`, `board` et `lastConnectedAt` dans `localStorage`. Zéro clé API, mot de passe Wi-Fi ou conversation.
- **Sélecteur intégré multi-CoreS3 (`public/js/serial/devicePickerDialog.js`)** :
  - Présenté uniquement lorsque plusieurs CoreS3 compatibles sont simultanément détectés (aucun choix silencieux ambigu). N'affiche que des informations réellement connues ou des libellés neutres.
- **Firmware, protocole USB, audio, sauvegarde automatique et sécurité inchangés** : aucun reflashage ni réinitialisation du CoreS3 requis.
