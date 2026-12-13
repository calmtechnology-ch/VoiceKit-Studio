# Rapport d'implémentation — VoiceKit Studio v0.3.0

**Date** : 2026-12-13  
**Version précédente** : `v0.2.0.1`  
**Version livrée** : `v0.3.0` — *Unified Studio & Web Flasher*  
**Firmware CoreS3** : `v0.1.0.2` / `VoiceKit v0.6.7.2` (**inchangé — aucun reflashage imposé**)

---

## 1. Résumé des modifications

VoiceKit Studio v0.3.0 unifie l'expérience utilisateur dans une interface Web unique et autonome permettant d'installer un firmware compatible, configurer l'assistant vocal par phrases interactives, tester immédiatement sur le M5Stack CoreS3 et enregistrer durablement les réglages :

- **Suppression complète du mode Expert** et de l'ancien bouton **Essayer**.
- **Nouvel en-tête compact sur une ligne** incluant le bouton **⚡ Firmware** (accessible en permanence, même déconnecté).
- **Application automatique en RAM** via un contrôleur centralisé (`configSyncController.js`) sans jamais écrire en NVS automatiquement.
- **Correction du timeout `apply_config`** (délais adaptés à la reconnexion TLS/WebSocket VoiceKit, suivi des réponses tardives, récupération contrôlée par `get_status` + `get_config`, métriques de durée USB).
- **Flasheur Web intégré** basé sur `esptool-js@0.7.1` servi localement sans CDN, chargement différé, verrouillage exclusif du port USB et outil développeur `npm run firmware:build`.
- **Amélioration de Personnalité** : nouvelle formulation (`Mon assistant est [Oscar, mon assistant personnel ▾].`), menu de profils structuré avec `[ + Créer un profil ]`, gestion complète des profils personnalisés sur ce PC, et bloc compact de 3 lignes pour les instructions personnalisées avec bouton `✎ Modifier`.

---

## 2. Liste des fichiers créés, modifiés et supprimés

| Action | Fichier | Description |
| :--- | :--- | :--- |
| **Supprimé** | `public/js/ui.js` | Ancien moteur de rendu HTML du mode Expert |
| **Supprimé** | `public/css/style.css` | Ancienne feuille de style du mode Expert |
| **Créé** | `public/js/configSyncController.js` | Contrôleur centralisé de synchronisation automatique RAM + récupération timeout |
| **Créé** | `public/js/firmware/firmwareManifest.js` | Schéma de manifeste v1, conversion offsets, sélection mode `update`/`full` |
| **Créé** | `public/js/firmware/firmwareValidator.js` | Validation manifeste, plages mémoire, protection NVS, SHA-256 et compatibilité ESP32-S3 |
| **Créé** | `public/js/firmware/serialPortCoordinator.js` | Verrouillage exclusif du port Web Serial entre VoiceKit Studio et le flasheur |
| **Créé** | `public/js/firmware/firmwareFlasher.js` | Wrapper `esptool-js@0.7.1` local, progression réelle, MD5 flash, traduction erreurs |
| **Créé** | `public/js/firmware/firmwareManager.js` | Chargement de paquets locaux et interrogation `/api/firmware/official` |
| **Créé** | `public/js/firmware/firmwareDialog.js` | Fenêtre guidée en 6 étapes « Installer ou mettre à jour VoiceKit » |
| **Créé** | `public/css/firmware.css` | Styles dédiés à la fenêtre Firmware |
| **Créé** | `tools/build-firmware-package.mjs` | Outil développeur `npm run firmware:build` (métadonnées PlatformIO + SHA-256) |
| **Créé** | `tests/v030-unified-flasher.test.mjs` | 8 nouvelles suites de tests automatisés v0.3.0 |
| **Créé** | `docs/V030_MIGRATION_ANALYSIS.md` | Analyse préalable, matrice de parité Expert→Unifié et diagnostic timeout |
| **Créé** | `docs/WEB_FLASHER.md` | Architecture et guide du flasheur Web |
| **Créé** | `docs/FIRMWARE_PACKAGING.md` | Guide de préparation et sécurité des paquets firmware |
| **Créé** | `docs/QUICK_TEST_V030.md` | Plan de tests manuels `QUICK-01`..`QUICK-08` et `FLASH-01`..`FLASH-06` |
| **Créé** | `docs/V030_IMPLEMENTATION_REPORT.md` | Présent rapport |
| **Modifié** | `package.json`, `.gitignore`, `server.js` | Version `0.3.0`, dépendance locale `esptool-js`, script `firmware:build`, exclusions binaires personnels, route locale `/vendor/esptool-js/bundle.js` |
| **Modifié** | `public/index.html`, `public/css/simple-mode.css` | Interface unique, en-tête compact avec `⚡ Firmware`, suppression Expert & `Essayer`, bloc instructions, menu profils |
| **Modifié** | `public/js/app.js`, `configuration.js`, `serialClient.js`, `diagnostics.js`, `profiles.js` | Auto-sync, délais adaptés, métriques durées commandes, `updateCustomProfile`, chargement lazy flasheur |
| **Modifié** | `public/js/simple/*` | Nouvelle formulation Personnalité, bloc instructions, gestion profils personnalisés, migration complète Avancé, tutoiement homogène |
| **Modifié** | `tests/interactive-config.test.mjs`, `tests/voicekit-studio.test.mjs` | Adaptation aux fonctions volontairement supprimées sans perte de couverture |
| **Modifié** | `README.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/INTERACTIVE_CONFIGURATION.md` | Mise à jour documentation v0.3.0 |

---

## 3. Fonctions migrées depuis le mode Expert

Toutes les fonctionnalités utiles de l'ancien mode Expert ont été préservées et intégrées :
- **Personnalité** : édition de `assistantName` et `role` (`Identité de l’assistant`), création/modification/duplication/renommage/suppression/import/export des profils personnalisés (`Gérer mes profils sur ce PC`).
- **Écoute** : niveau microphone temps réel (RMS + alerte saturation) dans `Réglages détaillés`.
- **Avancé** : prompt effectif complet (`Instructions système complètes`), métriques complètes (`avgVoiceUpdateUs`, `reconnectCount`, `errorCount`, `lastError`, durées commandes USB), bouton `Copier le diagnostic`, filtres de journaux (`Tous`, `Erreurs`, `Avertissements`) + `Effacer`, et `Valeurs par défaut`.

---

## 4. Fonctionnement de l'application automatique

- Toute modification validée dans un onglet passe par `configSyncController.scheduleApply()`.
- **Validation locale** avant envoi ; **regroupement (coalescing)** et debounce configurable des changements successifs ; **une seule commande `apply_config` en vol** ; protection contre les réponses obsolètes (`generation`).
- Changement de fournisseur : regroupe `provider`, `voice` et paramètres vocaux compatibles dans une seule trame atomique.
- Pendant une interaction vocale active (`LISTENING`, `PROCESSING`, `SPEAKING`), les modifications incompatibles sont différées jusqu'au retour à `READY`. `STOP` reste prioritaire en permanence.
- Aucune écriture automatique en NVS : seul le bouton **Enregistrer** écrit durablement en flash (`save_config`).

---

## 5. Diagnostic du timeout `apply_config`

- **Cause identifiée** : dans le firmware (`SerialProtocol.cpp` → `VoiceController.cpp` → `VoxCoreVoice::applyVoiceProfile()`), un changement de fournisseur/voix exécute de façon synchrone `_session.deactivate()` puis `_session.activate()` (fermeture TLS + DNS + handshake mbedTLS + WebSocket upgrade) **avant** d'émettre la réponse `sendOk(id, "apply_config")`. Cette séquence peut durer 4 à 10 s alors que `serialClient.js` utilisait un délai uniforme de `4000 ms` et ignorait les réponses tardives.
- **Correctif v0.3.0 (côté Web, sans reflashage requis)** :
  1. Délais adaptés par nature d'opération (`4000 ms` commandes rapides, `5000 ms` `apply_config` léger, `16000 ms` `apply_config` avec reconnexion IA — aligné sur `kReconnectTimeoutMs = 15000 ms` du firmware).
  2. Détection et prise en compte des réponses tardives (`onLateResponse`).
  3. Récupération contrôlée après timeout (`get_status` + `get_config`, une passe bornée, conservation du brouillon local, bouton contextuel **Réessayer** uniquement en cas de désynchronisation confirmée).
  4. Mesures de durée réelle de chaque commande USB enregistrées dans les diagnostics.

---

## 6. Architecture du flasheur Web

- Basé sur `esptool-js@0.7.1` (Apache-2.0), servi localement sur `/vendor/esptool-js/bundle.js` (zéro CDN).
- Chargement différé au clic sur `⚡ Firmware`.
- Verrouillage exclusif du port USB (`serialPortCoordinator.js`) arrêtant proprement la voix, les synchronisations et le transport NDJSON avant d'ouvrir le bootloader.
- Flux guidé en 6 étapes : Brancher → Sélectionner → Vérifier (chip `ESP32-S3` + confirmation manuelle CoreS3) → Confirmer (`Mise à jour` préservant la NVS ou `Installation complète`) → Progression réelle 0–100 % en octets + vérification MD5 → Terminé + reconnexion `hello`.

---

## 7. Procédure de préparation du firmware

1. Vérifier que `firmware/include/secrets.h` est configuré localement.
2. Exécuter `npm run firmware:build` (compile avec PlatformIO, lit les adresses réelles `0x0000`, `0x8000`, `0xe000`, `0x10000` via `pio project metadata`, calcule les SHA-256 et génère `firmware-packages/local/voicekit-studio-v0.1.0.2-personal/`).
3. Dans l'application Web, cliquer sur **⚡ Firmware** → **Choisir un paquet local** et sélectionner ce dossier.

---

## 8. Gestion des secrets

- `firmware/include/secrets.h` reste inchangé et exclu de Git.
- Les paquets personnels générés dans `firmware-packages/local/` sont marqués `category: "personal"`, `containsSecrets: true`, exclus par `.gitignore` (`firmware-packages/local/` et `*.bin`), jamais placés dans `public/` et jamais servis par `server.js`.
- Aucun secret n'est exporté dans les profils JSON ni dans les diagnostics.

---

## 9. Résultats des tests automatisés

Commande exécutée : `npm test` (`node --test tests/*.test.mjs`)

- **Résultat** : **31 / 31 PASS** (`0` échec, `0` ignoré, durée `~870 ms`).
  - `tests/voicekit-studio.test.mjs` : **14 / 14 PASS**
  - `tests/interactive-config.test.mjs` : **9 / 9 PASS**
  - `tests/v030-unified-flasher.test.mjs` : **8 / 8 PASS**
- Vérification de l'outil de packaging : `npm run firmware:build -- --skip-build` exécuté avec succès (génération du manifeste vérifié avec 4 images et empreintes SHA-256 dans `firmware-packages/local/`).

---

## 10. Vérifications visuelles effectuées

- **Vérification automatisée dans Chrome** : **NON EXÉCUTÉE** dans cette session (aucune session Chrome interactive ouverte).
- **Vérifications statiques effectuées** : contrôle direct de `public/index.html`, `public/css/simple-mode.css`, `public/css/firmware.css` (spécificité `:where(.vk-main) :where(button)`, en-tête flex sur une ligne, contrastes `#FFFFFF`/`#E1FF67`/`#163B36`, bloc instructions 17 px aligné à gauche 3 lignes max, menu profils compact), validé par les assertions automatisées.

---

## 11. Tests matériels restant à réaliser

Tous les tests matériels et visuels navigateur listés dans **[docs/QUICK_TEST_V030.md](QUICK_TEST_V030.md)** (`QUICK-01` à `QUICK-08`, `FLASH-01` à `FLASH-06`) restent à exécuter sur le M5Stack CoreS3 physique sous Windows 11.

---

## 12. Limitations connues

- Firmware CoreS3 inchangé (`v0.1.0.2` / `VoiceKit v0.6.7.2`) : la modification des instructions système nécessite toujours un enregistrement + redémarrage du CoreS3 pour la conversation.
- Les identifiants Wi-Fi et clés API restent compilés dans `firmware/include/secrets.h` : un firmware générique sans secrets ne dispose pas encore de provisioning post-flashage dans cette v0.3.0.
- Modes `Conversation continue`, `Wake Word` et `Actions personnalisées` non encore supportés par le firmware actuel.

---

## 13. Instructions de lancement sous Windows 11

```powershell
npm install
npm start
```
Ou double-cliquer sur **`start.bat`**, puis ouvrir **Google Chrome** ou **Microsoft Edge** sur `http://127.0.0.1:3000`.

---

## 14. Premier test QUICK à effectuer

Commencer par **QUICK-01** et **QUICK-02** dans [docs/QUICK_TEST_V030.md](QUICK_TEST_V030.md) (vérification visuelle de l'interface unique, de l'en-tête avec `⚡ Firmware`, puis connexion USB et bascule `Gemini ↔ OpenAI` dans **QUICK-05**).
