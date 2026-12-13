# Analyse préalable de migration — VoiceKit Studio v0.4.0

**Date** : 2026-12-13  
**Version de départ** : `v0.3.0` (Web) / `v0.1.0.2` (Firmware) / `VoiceKit v0.6.7.2`  
**Version cible** : `v0.4.0` — *Easy Installation & Configuration* (Web `v0.4.0` / Firmware `v0.4.0` / `VoiceKit v0.6.7.2`)

---

## 1. État initial vérifié

- **Tests automatisés existants** : `npm test` → **32 / 32 PASS** (`voicekit-studio.test.mjs`, `interactive-config.test.mjs`, `v030-unified-flasher.test.mjs`).
- **Chaîne de compilation** : PlatformIO Core `6.2.0` disponible localement, avec dépendance `VoiceKit` (`487d022d`) et `M5Unified@0.2.23` déjà résolus.
- **Sécurité des secrets existants** : `firmware/include/secrets.h` est exclu de Git (`.gitignore`), intact et jamais exposé par `server.js`.

---

## 2. Diagnostic des mécanismes actuels (v0.3.0)

### 2.1 Chargement à la connexion et faux conflits hors connexion

Dans `public/js/app.js` (v0.3.0) :
- Un unique booléen `state.hasLocalOfflineDraft` est activé dès que `markOfflineDraftIfDisconnected()` est appelé.
- Lors de `syncFromDevice()`, si `hasLocalOfflineDraft && !configsEqual(draftConfig, remoteActive)`, une modale de confirmation générique s'affiche :
  > « Tes réglages préparés hors connexion diffèrent de ceux actuellement actifs sur le CoreS3. »  
  > Boutons : « Appliquer mes réglages locaux » / « Charger ceux du CoreS3 »
- **Problèmes identifiés** :
  1. **Absence de visibilité des différences** : l'utilisateur ne voit pas quels paramètres diffèrent entre son PC et le CoreS3.
  2. **Aucune détection d'annulation** : si l'utilisateur modifie un réglage hors connexion puis le remet à sa valeur initiale, `hasLocalOfflineDraft` reste `true`.
  3. **Absence de référence synchronisée (`lastSyncedConfig`) et d'identifiant d'appareil (`deviceKey`)** : impossible de faire une fusion contrôlée (3-way merge) ou de détecter un changement de CoreS3.
  4. **Comparaison par sérialisation JSON simple** (`JSON.stringify`) : sensible à l'ordre des clés si un objet n'est pas reconstruit dans un ordre fixe.
  5. **Bouton Annuler absent** : l'utilisateur est forcé de choisir immédiatement sans pouvoir suspendre l'application automatique.

### 2.2 Gestion des identifiants et firmware générique

Dans `firmware/src/main.cpp` et `firmware/src/VoiceController.cpp` (v0.1.0.2) :
- Les identifiants (`WIFI_SSID`, `WIFI_PASSWORD`, `GEMINI_API_KEY`, `OPENAI_API_KEY`) proviennent exclusivement de `#include "secrets.h"` (ou `secrets.example.h`) à la compilation.
- `VoxCoreVoice::begin()` utilise `WiFiMode::MANAGED_WIFI` avec le SSID compilé. Aucune commande USB ne permet de scanner le Wi-Fi, tester une connexion, enregistrer un réseau ou modifier les clés API à l'exécution.
- **Découverte clé dans `VoxCoreVoice` (`v0.6.7.2`)** :
  - Si `vcfg.wifiMode = WiFiMode::EXTERNAL_WIFI` et `vcfg.wifiSSID = ""`, `VoxCoreVoice` délègue intégralement le Wi-Fi et le NTP à l'application hôte, et connecte automatiquement la session IA dès que `WiFi.status() == WL_CONNECTED && isSystemTimeValid()` et qu'une clé API est présente.
  - `VoxCoreVoice::setProviderApiKey(provider, key)` stocke des copies `String` (durée de vie sûre) et permet la mise à jour dynamique des clés sans recompilation.
  - `VoxCoreVoice::requestDisconnectSession()` et `resumeAutoReconnect()` permettent de suspendre proprement la session pendant un test Wi-Fi ou fournisseur.

### 2.3 Fenêtre Firmware et distribution

Dans `public/js/firmware/firmwareDialog.js` et `tools/build-firmware-package.mjs` (v0.3.0) :
- La vue principale expose immédiatement des concepts techniques : sélection de dossier local, `manifest.json`, fichiers `.bin`, commande `npm run firmware:build`, table de partitions, processeur.
- Aucun environnement PlatformIO générique excluant `secrets.h` n'existe encore (`m5stack-cores3` inclut `secrets.h` s'il est présent).
- `server.js` ne sert `/api/firmware/official` que si `firmware-packages/official/manifest.json` existe ; aucun script dédié ne produit encore le paquet générique dans `firmware-packages/generic/` (séparé de `firmware-packages/local/`).
- Aucun gestionnaire de catalogue GitHub Releases (`calmtechnology-ch/VoiceKit-Studio`) n'est encore en place.

### 2.4 Onglet Connexion et première installation

- L'onglet `Connexion` actuel se limite à un affichage en lecture seule de l'état USB, Wi-Fi et disponibilité des clés, avec une note renvoyant vers `secrets.h`.
- Aucun assistant de première configuration (5 étapes) ni écran d'accueil initial sur le CoreS3 (320×240) n'existent encore.
- Aucune section de réinitialisation granulaire (assistant / identifiants / tout) avec confirmation physique CoreS3 n'existe dans l'onglet `Avancé`.

---

## 3. Composants réutilisables (v0.3.0 → v0.4.0)

| Composant existant | Réutilisation en v0.4.0 |
| :--- | :--- |
| `public/js/configSyncController.js` | Conservé intégralement pour l'auto-sync RAM, debounce, file d'attente, timeout recovery et priorité `STOP`. Étendu avec une suspension temporaire en cas de conflit non résolu (`Annuler`). |
| `public/js/serialClient.js` | Conservé (découpage ≤ 128 o, délais adaptés, métriques, réponses tardives) + ajout des helpers de provisioning (`getSetupStatus`, `scanWifi`, `testWifi`, `configureWifi`, `testProvider`, `configureProvider`, `clearProvider`, `clearCredentials`, `restartDevice`) et filtrage strict des secrets dans les logs. |
| `public/js/firmware/firmwareFlasher.js`, `serialPortCoordinator.js`, `firmwareManifest.js`, `firmwareValidator.js` | Réutilisés directement pour le flashage guidé `esptool-js`, la vérification SHA-256/MD5 et la protection NVS. |
| `public/js/simple/*` | Conservés (identité graphique turquoise/jaune-vert, 7 onglets, phrases interactives, panneau CoreS3 en direct, profils personnalisés). |
| `firmware/src/ConfigManager.cpp`, `ProfileManager.cpp`, `Diagnostics.cpp` | Conservés ; `ConfigManager` reste dans le namespace NVS `vkstudio`, strictement séparé du nouvel espace NVS dédié aux identifiants (`vkcreds`). |

---

## 4. Plan d'architecture v0.4.0

1. **Firmware générique (`v0.4.0`)** :
   - Nouvel environnement PlatformIO `m5stack-cores3-generic` avec `-DVOICEKIT_GENERIC_FIRMWARE=1` excluant totalement `secrets.h` et `secrets.example.h`.
   - `CredentialsManager` (`firmware/include/CredentialsManager.h`, `firmware/src/CredentialsManager.cpp`) : stockage NVS dédié (`vkcreds`), versionné, modification partielle, champ vide non destructif, sauvegarde après validation, suppression granulaire.
   - `SetupManager` (`firmware/include/SetupManager.h`, `firmware/src/SetupManager.cpp`) : gestion Wi-Fi externe (`WiFi.persistent(false)`), scan asynchrone, test Wi-Fi non destructif avec rollback, test réel Gemini/OpenAI (HTTPS TLS), fenêtre d'autorisation physique tactile sur le CoreS3 (60 s) pour les opérations sensibles.
   - `DisplayUI` : écran d'accueil initial 320×240 (`Bienvenue !`, états de configuration, bouton tactile `[ Configuration USB ]` / `[ Autoriser ]`), retour automatique à l'interface vocale autonome dès la configuration complète.
   - `SerialProtocol` : commandes `get_setup_status`, `scan_wifi`, `test_wifi`, `configure_wifi`, `test_provider`, `configure_provider`, `clear_provider`, `clear_credentials`, `restart_device`, capacités déclarées dans `get_capabilities` + `deviceId` (eFuse MAC anonymisé) dans `hello`.
2. **Paquet générique et distribution** :
   - `tools/build-generic-firmware.mjs` (`npm run firmware:build:generic`) : compile `m5stack-cores3-generic`, vérifie l'absence de secrets, produit `firmware-packages/generic/voicekit-studio-v0.4.0-generic/` + `manifest.json` avec SHA-256.
   - `server.js` : expose `/api/firmware/catalog` et `/firmware/generic/*` uniquement pour les paquets génériques validés sans secrets, jamais `firmware-packages/local/`.
   - `public/js/firmware/firmwareCatalog.js` & `firmwareReleaseManager.js` : détection automatique du paquet générique local + vérification GitHub Releases (`calmtechnology-ch/VoiceKit-Studio`) sans jeton personnel et sans release fictive.
3. **Synchronisation et comparaison visuelle** :
   - `public/js/sync/configComparison.js` : comparaison normalisée indépendante de l'ordre des propriétés, extraction des différences métier en français (zéro secret, zéro nom JSON).
   - `public/js/sync/configMerge.js` : fusion contrôlée 3-voies (`baseSyncedConfig`, `draftConfig`, `remoteActive`) préservant les paramètres non modifiés et la cohérence fournisseur/voix.
   - `public/js/sync/configConflictDialog.js` : modale « Quelle configuration veux-tu utiliser ? » responsive avec aperçu des instructions longues et actions claires (`Garder les réglages du CoreS3`, `Utiliser les réglages du PC`, `Annuler`).
4. **Expérience utilisateur simplifiée** :
   - Fenêtre Firmware repensée autour des 5 états réels (À jour, Mise à jour disponible, Première installation, Version inconnue, Firmware indisponible) avec `Options avancées` repliables.
   - Assistant de première configuration en 5 étapes (`public/js/setup/*`).
   - Onglet `Connexion` repensé (Wi-Fi scanné par le CoreS3, Services IA Gemini/OpenAI, Informations techniques repliables).
   - Section `Réinitialiser mon CoreS3` dans `Avancé` (3 opérations distinctes avec confirmation).
