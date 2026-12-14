# Rapport d'implémentation — VoiceKit Studio v0.7.0 « Application Engine »

## 1. Résumé exécutif

La version **v0.7.0 (« Application Engine »)** de VoiceKit Studio et le firmware générique **v0.5.0** pour M5Stack CoreS3 (basé sur **VoiceKit v0.6.7.2**) introduisent une architecture multi-applications déclarative sans programmation ni recompilation pour l'utilisateur final, tout en préservant intégralement les fonctionnalités de la version stable `v0.6.1`.

- **Branche de développement** : `develop/v0.7.0` (issue de `main` avec tag `v0.6.1` intact).
- **Aucune modification** du tag `v0.6.1`, aucune fusion dans `main`, aucune publication GitHub Pages, aucun `git push` automatique.

---

## 2. Fonctionnalités réalisées

1. **Moteur d'applications embarqué (Firmware v0.5.0)** :
   - Cycle de vie unifié (`ApplicationBase` : `load`, `start`, `update`, `handleEvent`, `stop`), strictement non bloquant.
   - Validation JSON v1 (`ApplicationValidator`) : taille max `32 Ko`, slugs, capacités matérielles (`HardwareCapabilities`), rejet récursif de tout secret ou motif de clé API.
   - Persistance autonome **LittleFS** (`/vkapps/active_app.json` + `/vkapps/meta.json` avec somme **CRC32**) sur la partition `spiffs` existante de `default_16MB.csv` — aucune modification de partitionnement, séparation stricte de `vkcreds` et `vkstudio`, repli sûr vers `personal-assistant`.
   - Protocole USB NDJSON étendu (`get_applications`, `get_active_application`, `get_application_status`, `get_application_config`, `validate_application`, `preview_application`, `activate_application`, `stop_application`, `restore_application`) + transfert fragmenté avec accusés de réception, timeout et contrôle CRC32 (`app_transfer_begin`, `app_transfer_chunk`, `app_transfer_commit`, `app_transfer_abort`).
2. **Application 1 — Assistant personnel (`personal-assistant`)** :
   - Application native par défaut au premier démarrage et après repli sûr.
   - Zéro régression sur Gemini/OpenAI, voix, préécoute, profils, sauvegarde automatique, diagnostics, Wi-Fi et clés API.
3. **Application 2 — Quiz interactif (`interactive-quiz`)** :
   - Moteur déterministe pur (`QuizEngine`) : tirage sans répétition (Fisher-Yates matériel `esp_random()`), score et pourcentage calculés exclusivement sur le CoreS3 (jamais par l'IA).
   - Interface tactile M5GFX 320×240 paysage (`setRotation(0)`) bilingue FR/EN en 4 écrans + revue des corrections (`QuizView`), anti-rebond tactile, retour direct à l'Assistant personnel, bouton `STOP` permanent pendant la lecture vocale.
   - Fonctionnement 100 % autonome hors connexion au tactile + lecture vocale TTS optionnelle non bloquante via `VoiceController::speakText()` (`VoxCoreVoice::say()`).
   - Catalogue JSON déclaratif unique dans `public/apps/interactive-quiz.json` (3 thèmes : *Culture générale*, *Géographie*, *Sciences*, 6 questions FR/EN par thème, 3 réponses par question, aucune duplication dans le firmware).
4. **Nouvelle interface VoiceKit Studio v0.7.0 (Web Edition & Local Edition)** :
   - Onglet **Applications** dans la navigation principale (`Applications | Mon assistant | Mon CoreS3` / `Applications | My assistant | My CoreS3`).
   - Bibliothèque de cartes (2 applications réelles uniquement, icônes SVG originales, badge actif/essai, aucune carte factice).
   - Configuration interactive du Quiz par phrases naturelles sans crochets (`sentenceRenderer.js` + `fieldEditor.js`) avec boutons **Essayer le quiz** (prévisualisation temporaire) et **Activer sur mon CoreS3** (persistance autonome).
   - Détection automatique du firmware `v0.4.1` : aucune commande applicative incompatible envoyée, assistant personnel 100 % préservé, bannière claire proposant la mise à jour manuelle vers `v0.5.0`.

---

## 3. Compilation PlatformIO et taille réelle du firmware

Commande exécutée : `npm run firmware:build:generic` (`pio run -d firmware -e m5stack-cores3-generic`)

- **Statut** : `SUCCESS` (0 erreur, contrôle sécurité : 0 secret dans le binaire)
- **RAM statique** : `26.4 %` (`86 464` octets / `327 680` octets)
- **Flash** : `29.2 %` (`1 912 261` octets / `6 553 600` octets)
- **Paquet générique généré** : `firmware-packages/generic/voicekit-studio-v0.5.0-generic` (4 binaires vérifiés par SHA-256)
- **Web Edition (`dist-web/`)** : `69` fichiers, `2,91 Mo`, validé par `npm run verify:web` (CSP, chemins relatifs, zéro secret, zéro `/api/*`).

---

## 4. Résultats des tests automatisés

| Suite | Commande | Résultat |
| :--- | :--- | :--- |
| Tests unitaires Node.js (dont `v070-application-engine.test.mjs`) | `npm test` | **87 / 87 PASS** |
| Build + vérification Web Edition (`dist-web/`) | `npm run build:web && npm run verify:web` | **PASS** |
| Tests Playwright v0.7.0 (Local Edition) | `npx playwright test tests/e2e/studio-v070.spec.mjs` | **2 / 2 PASS** |
| Tests Playwright complets (Web Edition) | `npm run test:web` | **10 / 10 PASS** |
| Tests Playwright historiques (Local Edition `v0.5.x`) | `npm run test:e2e` | **24 / 25 PASS** (`studio-v052.spec.mjs` TEST-L préexistant avant v0.7.0) |

---

## 5. Éléments restant à valider sur le matériel physique CoreS3

Aucune mesure matérielle n'a été inventée. Les validations suivantes doivent être effectuées sur un M5Stack CoreS3 réel (voir `docs/QUICK_TEST_V070.md`) :

- Campagne rapide **QUICK-01 à QUICK-06** (statut actuel : `NON TESTÉ`).
- Mesures de performance et mémoire en conditions réelles (heap libre, min heap, PSRAM, DMA, temps de chargement/changement d'application, test d'endurance de 50 changements d'application consécutifs).

---

## 6. Limitations connues

- **Réponse orale A / B / C (STT)** : volontairement désactivée en `v0.7.0` sur VoiceKit `v0.6.7.2` en raison de la reconnexion nécessaire entre mode conversationnel et STT unitaire ainsi que de l'ambiguïté phonétique sur les lettres isolées. Le quiz fonctionne de manière fiable au tactile avec lecture vocale TTS optionnelle.
- **Test historique `studio-v052.spec.mjs` TEST-L** : échec déjà présent dans l'état initial du dépôt avant la branche `develop/v0.7.0` (non lié au moteur d'applications).
