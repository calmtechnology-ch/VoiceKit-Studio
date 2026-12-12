# Changelog — VoiceKit-Studio

## [0.1.0.1] - 2026-12-12

### Corrigé (Correctif QUICK-03)
- **Normalisation canonique des fournisseurs et énumérations VoiceKit** : ajout de fonctions centralisées (`ProfileManager::normalizeProvider`, `normalizeLanguage`, `normalizeStyle`, `normalizeTone`, `normalizeConfig` côté firmware ; `normalizeProvider`, `normalizeLanguage`, `normalizeStyle`, `normalizeTone` côté navigateur) imposant la représentation canonique unique `gemini` / `openai` et refusant explicitement tout fournisseur inconnu.
- **Correction du callback `onProfileApplied()`** : conversion systématique du retour majuscule de VoiceKit (`GEMINI` / `OPENAI`) vers `gemini` / `openai`, éliminant le faux message `"Cle API manquante pour le fournisseur actif."`.
- **Synchronisation des configurations actives (RAM uniquement, sans écriture NVS automatique)** : synchronisation de `ConfigManager::getActiveConfig()`, `VoiceController::currentConfig_`, du fournisseur effectif VoiceKit et du navigateur lors du basculement de secours au démarrage, des callbacks `onProfileApplied`, des rollbacks et des changements de profil.
- **Préservation du fournisseur, de la voix et du modèle lors d'un changement de volume** : une modification du volume ou du mode muet ne modifie jamais le fournisseur, la voix ni le modèle.
- **Fiabilisation des tests audio** :
  - `testTone()` fonctionne indépendamment des clés API, du Wi-Fi et de la session IA, et maintient le volume cible pendant toute la durée du bip (restauration différée non bloquante dans `update()`).
  - `testVoice()` vérifie dans l'ordre l'initialisation VoiceKit, le texte, le Wi-Fi, l'absence de reconnexion en cours (`RECONNECTING`), le fournisseur effectif normalisé, la clé API correspondante et la disponibilité réelle de la session (`SESSION_NOT_READY`) sans jamais signaler une clé manquante pour un problème de session.
- **Diagnostics exploitables (sans secrets, compatibles NDJSON)** : ajout des traces `[CONFIG]`, `[VOICE]`, `[KEYS]`, `[SESSION]` et `[TTS]`.
- **Tests de non-régression** : couverture automatisée ajoutée dans `tests/voicekit-studio.test.mjs` (variantes de casse, fournisseur inconnu, 1 ou 2 clés disponibles, volume après profil, synchronisation après changement de fournisseur et cohabitation NDJSON).

## [0.1.0] - 2026-12-12

### Ajouté
- Firmware PlatformIO autonome pour M5Stack CoreS3 basé sur **VoiceKit v0.6.7.2** (`VoxCoreVoice` + `VoiceInteractionController` + `VoiceCaptureValidator`).
- Interface tactile autonome 320×240 (M5GFX, orientation paysage native rotation `0`) utilisable sans PC ni USB.
- Protocole USB bidirectionnel **NDJSON v1** (15 commandes + 11 événements asynchrones, priorité immédiate `STOP`, séparation des logs firmware).
- Persistance NVS (`Preferences`) avec séparation stricte Édition / RAM / Enregistré, validation avant écriture et vérification par relecture.
- Serveur local Node.js natif (`127.0.0.1:3000`, zéro dépendance externe, zéro CDN) et lanceur Windows `start.bat`.
- Interface Web 3 zones en français (Tableau de bord, Intelligence artificielle, Voix et langue, Personnalité, Audio, Interaction, Profils, Diagnostics + CoreS3 en direct).
- 6 profils JSON préconfigurés sans secrets (Oscar, English Teacher, Traducteur, Assistant scientifique, Conteur, Personnalisé).
- Suite de tests automatisés Node.js (`tests/voicekit-studio.test.mjs`).
- Documentation complète (`README.md`, `docs/REUSE_ANALYSIS.md`, `docs/ARCHITECTURE.md`, `docs/PROTOCOL.md`, `docs/TEST_PLAN.md`).
