# Rapport d'implémentation — VoiceKit Studio v0.4.0

**Date** : 2026-12-13  
**Version précédente** : `v0.3.0` (Web) / `v0.1.0.2` (Firmware)  
**Version livrée** : `v0.4.0` — *Easy Installation & Configuration* (Web `v0.4.0` / Firmware `v0.4.0` / `VoiceKit v0.6.7.2`)

---

## 1. Résumé des modifications

VoiceKit Studio v0.4.0 permet à toute personne possédant un M5Stack CoreS3 de créer un assistant vocal autonome **sans compilation, sans PlatformIO et sans manipulation de fichiers techniques** :
- Firmware générique distribuable (`m5stack-cores3-generic`) excluant totalement `secrets.h`.
- Stockage persistant dédié aux identifiants (`CredentialsManager`, namespace NVS `vkcreds`) séparé de `StudioConfig` (`vkstudio`).
- Écran d'accueil 320×240 sur le CoreS3 + autorisation physique tactile temporaire pour les opérations USB sensibles.
- Extension du protocole NDJSON (scan Wi-Fi, test/configuration Wi-Fi avec repli, test/configuration/suppression des clés Gemini et OpenAI, réinitialisation granulaire, redémarrage).
- Nouvelle logique de synchronisation centrée sur le CoreS3 (8 cas) avec fenêtre de comparaison visuelle en français uniquement en cas de véritable conflit.
- Fenêtre Firmware radicalement simplifiée (5 cas réels) avec détection automatique du paquet générique et vérification GitHub Releases.
- Assistant de première configuration en 5 étapes, onglet Connexion repensé et section « Réinitialiser mon CoreS3 » dans Avancé.

---

## 2. Fichiers créés et modifiés

| Action | Fichiers |
| :--- | :--- |
| **Créés (Firmware)** | `firmware/include-generic/secrets.h`, `firmware/include/CredentialsManager.h`, `firmware/src/CredentialsManager.cpp`, `firmware/include/SetupManager.h`, `firmware/src/SetupManager.cpp` |
| **Créés (Web & Outils)** | `public/js/sync/configComparison.js`, `public/js/sync/configMerge.js`, `public/js/sync/configConflictDialog.js`, `public/js/firmware/firmwareCatalog.js`, `public/js/firmware/firmwareReleaseManager.js`, `public/js/setup/setupState.js`, `public/js/setup/setupWizard.js`, `tools/build-generic-firmware.mjs` |
| **Créés (Tests & Docs)** | `tests/v040-easy-install-config.test.mjs`, `docs/V040_MIGRATION_ANALYSIS.md`, `docs/FIRST_SETUP.md`, `docs/CREDENTIALS_SECURITY.md`, `docs/GENERIC_FIRMWARE.md`, `docs/CONFIG_SYNCHRONIZATION.md`, `docs/QUICK_TEST_V040.md`, `docs/V040_IMPLEMENTATION_REPORT.md` |
| **Modifiés (Firmware)** | `firmware/platformio.ini`, `firmware/include/Version.h`, `firmware/include/DisplayUI.h`, `firmware/src/DisplayUI.cpp`, `firmware/include/VoiceController.h`, `firmware/src/VoiceController.cpp`, `firmware/include/SerialProtocol.h`, `firmware/src/SerialProtocol.cpp`, `firmware/src/main.cpp` |
| **Modifiés (Web & Config)** | `package.json`, `server.js`, `public/index.html`, `public/css/firmware.css`, `public/js/app.js`, `public/js/configuration.js`, `public/js/configSyncController.js`, `public/js/diagnostics.js`, `public/js/serialClient.js`, `public/js/simple/simpleView.js`, `public/js/firmware/firmwareDialog.js`, `public/js/firmware/firmwareValidator.js`, `tests/interactive-config.test.mjs` |
| **Modifiés (Docs)** | `README.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/PROTOCOL.md`, `docs/WEB_FLASHER.md`, `docs/FIRMWARE_PACKAGING.md`, `docs/TEST_PLAN.md` |

---

## 3. Architecture du firmware générique

- Environnement PlatformIO `m5stack-cores3-generic` avec `-Iinclude-generic` prioritaire devant `-Iinclude` et `-DVOICEKIT_GENERIC_FIRMWARE=1`.
- Démarrage non bloquant sans Wi-Fi, sans clé API, sans Internet et sans PC : le protocole USB NDJSON reste actif en permanence.
- `VoiceController` utilise `WiFiMode::EXTERNAL_WIFI` afin que `SetupManager` pilote le Wi-Fi (`WiFi.persistent(false)`), le NTP, le scan asynchrone, les tests Wi-Fi avec rollback et les tests HTTPS Gemini/OpenAI dans une tâche FreeRTOS dédiée (stack 8 Ko, cœur 0).

---

## 4. Gestion des identifiants

- `CredentialsManager` gère `wifiSsid`, `wifiPassword`, `geminiApiKey`, `openaiApiKey`, la version de format (`1`) et `setupCompleted` dans le namespace NVS `vkcreds` (vérification par relecture après chaque écriture).
- Un champ vide ne supprime jamais un identifiant existant ; chaque fournisseur peut être modifié ou supprimé indépendamment.

---

## 5. Protection réelle des secrets et limitations

- Transmission directe navigateur → CoreS3 par Web Serial ; jamais de passage par `server.js`, jamais de `localStorage`/`sessionStorage`/profils/diagnostics.
- Filtrage défensif supplémentaire (`sanitizeLogText`) sur tous les journaux.
- Autorisation physique tactile temporaire sur le CoreS3 pour les opérations sensibles.
- **Limitation documentée** : la partition NVS Arduino-ESP32 standard n'est pas chiffrée matériellement (aucune clé universelle compilée, aucun eFuse irréversible activé automatiquement). Détails complets dans `docs/CREDENTIALS_SECURITY.md`.

---

## 6. Nouvelle logique de synchronisation

- Le CoreS3 est la référence par défaut à la connexion.
- Comparaison métier normalisée indépendante de l'ordre des clés JSON (`configComparison.js`).
- Suivi explicite des modifications volontaires (`userModifiedFields`) avec purge automatique des modifications annulées (`pruneRevertedModifiedFields`).
- Matrice complète à 8 cas (`evaluateConnectionSyncDecision`), incluant la détection de changement de CoreS3 via `deviceId` (MAC eFuse).

---

## 7. Présentation de la fenêtre de comparaison

- Titre « Quelle configuration veux-tu utiliser ? », tableau en français présentant uniquement les paramètres différents (aperçu dépliable pour les instructions longues, zéro secret, zéro nom JSON).
- Actions claires : **Garder les réglages du CoreS3**, **Utiliser les réglages du PC** (fusion contrôlée 3-voies sans écraser les réglages non modifiés, RAM uniquement), **Annuler** (mise en pause de l'application automatique).

---

## 8. Fonctionnement de la fenêtre Firmware

- Vue principale épurée autour des 5 états réels : À jour, Mise à jour disponible (avec avertissement spécifique si passage depuis `v0.1.0.2`), Première installation, Version inconnue, Indisponible.
- Détection automatique du paquet générique local ou GitHub Release compatible, sans sélection manuelle de fichiers.
- Outils développeur regroupés dans **Options avancées**.

---

## 9. Résultats de compilation

- Commande : `npm run firmware:build:generic` (`pio run -d firmware -e m5stack-cores3-generic`).
- Statut : **SUCCESS** en `67,71 s`.
- Contrôle binaire anti-fuite de secrets : **PASS** (aucun secret de `secrets.h` ni placeholder présent dans `firmware.bin`).

---

## 10. Consommation mémoire

- **RAM statique** : `85 832 o / 327 680 o` (**26,2 %**)
- **Flash (partition app)** : `1 814 733 o / 6 553 600 o` (**27,7 %**)
- **PSRAM libre** : à relever sur matériel réel via `get_diagnostics` (non mesurable statiquement à la compilation).

---

## 11. Résultats des tests automatisés

- Commande : `npm test` (`node --test tests/*.test.mjs`)
- Résultat : **43 / 43 PASS** (`0` échec, durée `~1,3 s`).
  - `tests/voicekit-studio.test.mjs` : 15 / 15 PASS
  - `tests/interactive-config.test.mjs` : 9 / 9 PASS
  - `tests/v030-unified-flasher.test.mjs` : 8 / 8 PASS
  - `tests/v040-easy-install-config.test.mjs` : 11 / 11 PASS

---

## 12. Vérifications visuelles réellement effectuées

- Vérification statique de l'ensemble du DOM (`public/index.html`, `simpleView.js`, `firmwareDialog.js`, `configConflictDialog.js`, `setupWizard.js`) et des règles CSS responsives (`firmware.css`).
- Vérification des routes HTTP réelles sur serveur local (`/api/firmware/catalog`, `/firmware/generic/*`, `/vendor/esptool-js/bundle.js`).
- Aucun test visuel sur CoreS3 physique ni capture navigateur interactive n'a été exécuté durant cette session.

---

## 13. État du paquet générique produit

- Emplacement : `firmware-packages/generic/voicekit-studio-v0.4.0-generic/` (+ `firmware-packages/generic/latest.json`).
- Contenu vérifié : `bootloader.bin` (`0x0000`), `partitions.bin` (`0x8000`), `boot_app0.bin` (`0xe000`), `firmware.bin` (`0x10000`), `manifest.json` (SHA-256 vérifiés, `category: "generic"`, `containsSecrets: false`).
- Détecté automatiquement par `server.js` sur `/api/firmware/catalog`.

---

## 14. Limitations restantes

- Aucune Release GitHub v0.4.0 publiée automatiquement (action volontairement réservée au mainteneur).
- Signature cryptographique Ed25519 préparée dans le schéma du manifeste (`signature.status: "unsigned-local"`), à signer lors de la publication officielle.
- NVS Arduino-ESP32 non chiffrée matériellement (documenté dans `docs/CREDENTIALS_SECURITY.md`).
- Les tests matériels `QUICK-01` à `QUICK-17` restent à exécuter sur CoreS3 physique.

---

## 15. Tests matériels à effectuer

Voir le plan complet dans `docs/QUICK_TEST_V040.md` (`QUICK-01` à `QUICK-17`, tous actuellement `NON TESTÉ`).

---

## 16. Procédure exacte de démarrage

```bash
npm start
```
Puis ouvrir `http://127.0.0.1:3000` dans Google Chrome ou Microsoft Edge.

---

## 17. Premier test QUICK à réaliser

Commencer par **`QUICK-01`** (connexion d'un CoreS3 déjà configuré sans modification locale) puis **`QUICK-05` → `QUICK-07`** (installation du firmware générique `v0.4.0` depuis la nouvelle fenêtre Firmware).
