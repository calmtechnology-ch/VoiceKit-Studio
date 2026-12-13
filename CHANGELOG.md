# Changelog — VoiceKit-Studio

## [0.2.0] - 2026-12-13

### Ajouté (Interactive Configuration)
- **Mode Simple par phrases interactives** (affiché par défaut) fidèle à la maquette `docs/mockups/VoiceKit-Studio-v2.html` :
  - Identité visuelle turquoise sombre (`#08686f` / `#258e92`), accent `#E1FF67`, logo onde sonore, panneaux translucides et dimensions responsives `clamp()` optimisées pour `1920×1080`, `1600×900`, `1366×768` et `1280×720`.
  - Moteur générique de phrases interactives (`public/js/simple/` : `capabilityResolver.js`, `fieldEditor.js`, `sentenceRenderer.js`, `sentenceDefinitions.js`, `livePanel.js`, `simpleView.js` + `public/css/simple-mode.css`) construit exclusivement avec les API DOM (zéro `innerHTML`, zéro dépendance externe).
  - 7 onglets synchronisés : **Conversation**, **Personnalité**, **Écoute**, **Audio**, **Actions**, **Connexion** et **Avancé**.
  - Fenêtres contextuelles (`<dialog>`) ancrées au mot cliqué : listes de sélection, sélecteur de voix filtrable par genre, champs texte et multiligne avec compteur de caractères, curseurs numériques (volume, seuils VAD), fermeture `Échap` et restauration du focus.
  - Bouton haut-parleur inline à côté de la voix réutilisant `voicePreview.js` pour une lecture réelle sur le CoreS3 (`test_voice`, sans `window.speechSynthesis`).
  - Panneau **CoreS3 en direct** synchronisé avec les états réels du matériel (`getContextualButtonSpec()`, `computeConfigActionStates()`, onde animée uniquement sur activité réelle, priorité `STOP`).
- **Double mode `[ Simple ] [ Expert ]`** dans l'en-tête :
  - Bascule instantanée sans reconnexion USB ni perte de modification ; mémorisation uniquement de la préférence d'affichage dans `localStorage`.
  - Mode Expert `v0.1.0.2` intégralement conservé.
- **Protection des réglages hors connexion** : aucune fausse connexion, catalogues locaux identifiés comme non vérifiés hors ligne, et confirmation explicite à la connexion USB si un brouillon local diffère du CoreS3.
- **Tests automatisés et documentation v0.2.0** :
  - Ajout de `tests/interactive-config.test.mjs` (19/19 tests automatisés passants au total).
  - Création de `docs/V020_INTEGRATION_ANALYSIS.md`, `docs/INTERACTIVE_CONFIGURATION.md`, `docs/QUICK_TEST_V020.md` et `docs/V020_IMPLEMENTATION_REPORT.md`.

### Notes techniques
- Aucune modification du firmware (`v0.1.0.2`) ni de `VoiceKit v0.6.7.2` : aucun reflashage du CoreS3 requis.

## [0.1.0.2] - 2026-12-12

### Amélioré (Simplification de l'ergonomie)
- **Interface tactile du CoreS3 (`DisplayUI`)** :
  - Suppression du bouton STOP secondaire permanent ; remplacement par un **unique bouton contextuel centré (296 × 70 px)** partageant la même logique pour l'affichage et le tactile : `PARLER` (vert, prêt), `TERMINER` (bleu, écoute), `ANNULER` (orange, traitement), `STOP` (rouge, réponse), `CONNEXION...` / `INDISPONIBLE` (gris désactivé), et `REESSAYER` en cas d'erreur uniquement si la récupération est réellement disponible.
  - Suppression des informations techniques internes sur l'écran principal (`RESTITUTION_EN_COURS`, identifiants internes d'états, session redondante), conservées dans les diagnostics Web.
  - Conservation de l'anti-rebond, de la protection contre les doubles captures et du mécanisme d'interruption prioritaire `STOP` sans déclenchement d'état suivant sur doigt maintenu.
- **Bandeau supérieur unifié dans l'interface Web** :
  - Bandeau fixe (sticky) commun à toutes les rubriques avec trois commandes globales : **Essayer** (bleu), **Enregistrer** (vert) et **Restaurer** (neutre avec bordure, confirmation uniquement si des modifications non enregistrées vont être perdues), visuellement séparées du bouton **Connecter / Déconnecter**.
  - Suppression des boutons redondants (`Appliquer`, `Appliquer les paramètres vocaux`, `Appliquer le fournisseur sur le CoreS3`, `Appliquer temporairement`, `Appliquer les réglages audio`, `Enregistrer durablement`, `Enregistrer le profil actif sur le CoreS3`).
  - Indicateur d'état unique sans jargon technique (`Hors connexion`, `Modifications en attente`, `Essai en cours`, `Configuration enregistrée`, `Synchronisation nécessaire`, `Redémarrage nécessaire`) et désactivation automatique des boutons sans effet.
- **Page Voix et langue** :
  - Bouton unique **« Écouter sur le CoreS3 »** orchestrant de manière événementielle l'application temporaire des seuls paramètres vocaux modifiés (sans toucher aux modifications en attente dans les autres rubriques et sans écriture permanente), l'attente effective de la disponibilité de la session (sans délai arbitraire), puis la lecture (`Préparation de la voix…` → `Lecture en cours…`) avec interruption immédiate possible.
  - Remplacement des badges répétés « Directive textuelle » par une information synthétique accompagnée d'une rubrique repliable « En savoir plus ».
- **Aperçu CoreS3 en direct dans le navigateur** :
  - Harmonisation complète avec le bouton contextuel unique du CoreS3 (`PARLER`, `TERMINER`, `ANNULER`, `STOP`), opérationnel dans le navigateur et synchronisé en temps réel avec l'appareil, avec suppression des commandes de conversation redondantes.
- **Tests automatisés et plan de validation** :
  - Ajout des tests automatisés UX et non-régression dans `tests/voicekit-studio.test.mjs` et des tests matériels ciblés `UX-01` à `UX-05` dans `docs/TEST_PLAN.md`.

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
