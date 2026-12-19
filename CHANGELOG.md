# Changelog — VoiceKit-Studio

## [0.7.2] - 2026-12-19

### Ajouté (Export de 5 projets PlatformIO autonomes et refonte de « Voir le code »)
- **Export ZIP 100 % navigateur de 5 projets PlatformIO complets (`public/js/apps/zipBuilder.js`, `public/js/apps/exampleCodeGenerator.js`)** :
  - Génération d'archives ZIP standards côté navigateur (zéro CDN, zéro endpoint Node, compatible Local Edition et Web Edition statique / GitHub Pages en sous-répertoire).
  - Cinq archives fixes à dossier racine unique contenant directement `platformio.ini`, `src/main.cpp`, `include/AppConfig.h`, `include/secrets.example.h`, `README.md` (FR/EN) et `.gitignore` :
    - `VoiceKit-TTS.zip` (synthèse vocale avec fournisseur, voix, langue, volume et texte exacts)
    - `VoiceKit-STT.zip` (dictée micro ES7210, accents UTF-8 `DejaVu18`/`DejaVu12`, gestion du silence et durée max)
    - `VoiceKit-Assistant-CoreS3.zip` (conversation autonome avec nom, fournisseur, voix, langue, volume, ton, longueur et instructions effectives)
    - `VoiceKit-Commandes.zip` (`include/Commandes.h` + 8 actions locales `ToolRegistry`, volume transmis exactement y compris `0`, reconnaissance stricte FR/EN et mode tactile local sans clé)
    - `VoiceKit-Quiz.zip` (`include/QuizData.h` issu du vrai catalogue, thème et nombre de questions choisis, tirage aléatoire sans répétition, score local, jouable 100 % hors ligne même si la voix est activée)
  - Premier `Build` (`pio run`) garanti sans `include/secrets.h` ni modification manuelle ; garde-fou empêchant tout envoi de valeurs factices aux services IA.
- **Refonte pédagogique de la fenêtre « Voir le code » (`public/js/views/codeViewerDialog.js`, `public/js/views/appIcons.js`, `public/css/simple-mode.css`, `public/js/apps/examplesI18n.js`)** :
  - Structure claire de haut en bas : en-tête compact avec icône SVG, bloc « Votre projet » avec les seuls paramètres réellement exportés, action principale unique « Télécharger le projet PlatformIO (.zip) » visible dès `1366 × 768`, avertissement explicite avant action et 3 sections repliables (code source replié au départ avec sélecteur de fichier et « Copier ce fichier »).
  - Un seul conteneur de défilement vertical (zéro double scrollbar), traduction complète FR/EN, navigation clavier (`Échap`, restitution du focus), liste blanche stricte sans aucune fuite de secret.
- **Corrections de fidélité et tests** :
  - Transmission du volume réel pour Commandes vocales et export complet du catalogue réel pour Quiz interactif (`public/js/app.js`, `public/js/apps/applicationRegistry.js`).
  - Ajout de `tests/v072-project-export.test.mjs`, `tests/e2e/studio-v072.spec.mjs`, du test `WEB-V072` dans `tests/e2e-web/web-edition.spec.mjs` et du guide `docs/QUICK_TEST_V072.md` (`QUICK-05A` à `QUICK-05D` + `QUICK-06`).
  - Version Studio portée à `0.7.2` (`package.json`, `package-lock.json`, `viewRouter.js`, `index.html`). Le firmware générique reste en `v0.5.3` et `VoiceKit` en `v0.6.7.2`.

## [0.7.1.5] - 2026-12-19

### Corrigé (Reconnaissance stricte des commandes vocales locales sur M5Stack CoreS3 — QUICK-04C / QUICK-04D)
- **Grammaire fermée de phrases complètes (`firmware/include/VoiceCommandMatcher.h`, `firmware/src/InteractiveDemoController.cpp`, `firmware/include/InteractiveDemoController.h`)** :
  - Remplacement de la recherche permissive par sous-chaînes (`indexOf`) et premier mot-clé gagnant par une correspondance exacte sur une table fermée de formulations complètes FR/EN pour les 8 actions autorisées (`set_screen_color`, `draw_shape`, `clear_screen`, `adjust_volume`).
  - Normalisation UTF-8 prudente sur une copie (majuscules accentuées, accents français, ligatures `Œ/œ`, espaces multiples, apostrophes droites et typographiques, ponctuation de fin, préfixes/suffixes de politesse explicites) sans fusionner de mots distincts ni altérer la transcription originale transmise à l'écran et à Studio.
  - Rejet strict, avant tout appel à `executeLocalCommand`, des faux positifs par sous-chaîne (« Il est ouvert. »), négations (« Ne mets pas de rouge. », « N’affiche pas un cercle », « Don't show a red screen »), énoncés descriptifs (« Le ballon est rond. », « Le ciel est bleu »), citations rapportées, mots-clés isolés et demandes composées (« Affiche un cercle bleu. », « Show a blue circle »).
  - Message de rejet explicite FR/EN dans `voice_command_result` (« Une seule commande à la fois. » / « One command at a time. » sur demande composée, sinon « Commande vocale non reconnue. » / « Unknown voice command. »), sans modifier couleur, forme ni volume.
- **Alignement du moteur JS et de l'exemple C++ « Voir le code » (`public/js/apps/voiceCommandGrammar.js`, `public/js/apps/voiceCommandsEngine.js`, `public/js/apps/exampleCodeGenerator.js`)** :
  - Source commune de la grammaire fermée partagée entre `voiceCommandsEngine.js` et `exampleCodeGenerator.js`, vérifiée en parité stricte avec `firmware/include/VoiceCommandMatcher.h`.
  - Suppression des `indexOf` permissifs dans l'exemple C++ autonome téléchargeable (`voicekit_commands_example.cpp`), ajout de `adjust_volume` dans `ToolRegistry`, maintien de la compilation autonome sans dépendance privée et séparation de `secrets.example.h`.
- **Preuves automatisées, firmware générique et versioning** :
  - Ajout du corpus commun FR/EN `tests/fixtures/voice-command-corpus.json` (59 cas), des tests C++ hôte `tests/cpp/test_voice_commands.cpp`, de `tests/v0715-voice-commands.test.mjs` (moteur JS, analyseur C++ de production, parité de grammaire et exécution/compilation de l'exemple C++ réellement généré) et du parcours Playwright `tests/e2e/studio-v0715.spec.mjs` (succès → rejets → succès, zéro `exec_local_command` navigateur, non-filtrage de la dictée libre).
  - Passage du firmware générique de `v0.5.2` à `v0.5.3` (`firmware-packages/generic/voicekit-studio-v0.5.3-generic`, sans secrets, partitionnement et NVS préservés, `VoiceKit v0.6.7.2` inchangé).
  - Version affichée `v0.7.1.5` dans les éditions locale et statique (`package.json` / `package-lock.json` en `0.7.1+5`).

## [0.7.1.4] - 2026-12-19

### Corrigé (Rendu embarqué STT sur M5Stack CoreS3 — QUICK-03A)
- **Réinitialisation complète de l'état graphique et isolation des styles (`firmware/src/InteractiveDemoController.cpp`, `firmware/include/InteractiveDemoController.h`, `firmware/src/DisplayUI.cpp`, `firmware/src/QuizView.cpp`)** :
  - Correction de l'héritage de `M5.Display.setTextSize(3)` laissé par `DisplayUI::drawMainButton()` (qui agrandissait `Font2` à 48 px de haut pour un interligne figé de 18 px, provoquant chevauchements, effacements de lignes et collision titre/badge).
  - Application explicite avant chaque mesure et dessin (`applyDemoTextStyle`) : police, taille `1.0f × 1.0f`, ancrage, couleurs, `setTextWrap(false, false)`, `setTextPadding(0)` et zone de découpage.
  - Restauration systématique d'un état compatible (`Font0`, taille `1.0f`, `top_left`, `padding 0`, `clearClipRect()`, sans modifier la rotation) après chaque rendu et dans `exitDemo()`, plus garde-fou `setFont(&fonts::Font0)` dans `DisplayUI` et `QuizView`.
- **Police UTF-8 française dédiée et mise en page déterministe (`firmware/include/SttFont.h`, `firmware/include/SttTextLayout.h`)** :
  - Ajout de deux polices bitmap compactes `lgfx::GFXfont` avec `EncodeRange` issues de **Liberation Sans Regular** (SIL Open Font License 1.1, ~9 Ko Flash au total) : `kSttFontUi14` (en-tête, badge, bandeau commandes) et `kSttFontBody18` (transcription dans la carte), couvrant ASCII, Latin-1 complet (`à â ç é è ê ë î ï ô ù û ü É À`…), `Œ/œ`, apostrophes et guillemets typographiques (`‘ ’ “ ” « »`), tirets, `…` et `€`.
  - Moteur de mise en page UTF-8 pur C++ (`SttTextLayout.h`) : découpage aux frontières de mots puis de codepoints UTF-8 (jamais au milieu d'un caractère multi-octets), respect des sauts de ligne `\n`, replis locaux non destructifs (sans modifier `finalText_` / `interimText_`), troncature mesurée avec `...` uniquement si nécessaire, et régions strictement disjointes (`En-tête 0..319 × 0..39`, `Carte 10..309 × 44..199`, `Texte 20..299 × 54..189`, `Niveau micro 20..299 × 212..221`).
  - Mesure dynamique du badge depuis le bord droit avec marges internes et réserve d'au moins 8 px avant le titre ; libellés d'état réels FR/EN (« Prêt », « Écoute », « Analyse », « Terminé », « Annulé », « Silence », « Erreur ») et effacement de l'ancien résultat après annulation, silence ou erreur.
  - Mise à jour isolée de la barre de niveau micro pendant l'écoute uniquement, sans repeindre la transcription.
- **Tests, firmware générique et versioning** :
  - Ajout des tests C++ natifs `tests/cpp/test_stt_layout.cpp` (mesure réelle sur les glyphes `SttFont.h`, phrases de référence, accents, apostrophe typographique, UTF-8 invalide, tailles héritées 1/2/3, collisions titre/badge FR/EN) et de `tests/v0714-stt-display.test.mjs`.
  - Passage du firmware générique de `v0.5.1` à `v0.5.2` (`firmware-packages/generic/voicekit-studio-v0.5.2-generic`, sans secrets, partitionnement et NVS préservés, `VoiceKit v0.6.7.2` inchangé).
  - Version affichée `v0.7.1.4` dans les éditions locale et statique (`package.json` / `package-lock.json` en `0.7.1+4`).

## [0.7.1.3] - 2026-12-19

### Corrigé (Changement de voix TTS et écoute en un seul clic — QUICK-02C)
- **Préparation et comparaison fiable des paramètres temporaires (`public/js/apps/ttsDemoController.js`, `public/js/app.js`)** :
  - Capture immuable au clic du texte et des paramètres (`provider`, `voice`, `language`, `volume`) et verrouillage de l'édition pendant un essai actif.
  - Suivi par carte des derniers réglages actifs fiables distincts du profil permanent `Oscar` (`demoSavedAssistantSnapshot`), invalidé sur changement de carte, déconnexion, erreur, réinitialisation ou sortie ; évite toute reconfiguration inutile si la voix est inchangée tout en garantissant les retours `Echo → Ballad → Echo`.
  - Isolation de `applyTemporaryTtsConfig` (sans attente fixe de `1 200 ms`) tout en préservant `applyTemporaryDemoVoiceConfig` pour la démo STT ; un changement de volume seul (`81 → 67 %`) reste rapide sans reconnexion forcée.
- **Attente conditionnelle de disponibilité et relance bornée (`public/js/apps/ttsDemoController.js`, `public/js/views/applicationsView.js`, `public/js/apps/examplesI18n.js`)** :
  - Remplacement de la pause fixe de `1 200 ms` par une attente conditionnelle, bornée (`readinessTimeoutMs = 15000`, `readinessPollIntervalMs = 400`) et annulable par `STOP`, exploitant les événements `session_changed`, `config_applied`, `status_changed` et `wifi_changed` ainsi que des appels `get_status` frais et non superposés (validation de `state`, `sessionState`, `interactionState`, `provider`, `voice`, `language`, `wifiConnected`, clé API, `!audioPlaying`, `!micActive`, sans se fier à un ancien `READY`).
  - Phase dédiée `reconnecting` affichant « Préparation de la voix… » (`Preparing voice…` en EN) sans alerte rouge, avec `Écouter` désactivé et `STOP` utilisable.
  - Gestion de la course transitoire : sur refus structuré `RECONNECTING`, ou `SESSION_NOT_READY` en contexte transitoire confirmé, jusqu'à `2` relances bornées (`retryDelayMs = 350`) dans le budget global de `15 s` sans réappliquer `apply_config` ni afficher de toast rouge intermédiaire.
  - Interdiction absolue de réémission après acceptation, démarrage, fin ou timeout USB (`COMMAND_TIMEOUT`) pour éliminer tout risque de double lecture ; échec immédiat sur erreurs non transitoires (`MISSING_API_KEY`, `WIFI_DISCONNECTED`, `INVALID_PROVIDER`).
- **Tests et versioning** :
  - Ajout de `tests/v0713-tts-voice-switch.test.mjs` (11 tests unitaires avec horloge simulée) et `tests/e2e/studio-v0713.spec.mjs` (6 tests Playwright couvrant reconnexion 3 s, cycle `Echo → Ballad → Echo → Ballad`, refus transitoires `RECONNECTING`/`SESSION_NOT_READY`, `STOP`/sortie pendant attente, budget 15 s, clé absente/Wi-Fi coupé, volume seul et FR/EN).
  - Version affichée `v0.7.1.3` dans les éditions locale et statique (`package.json` / `package-lock.json` en `0.7.1+3`). Firmware CoreS3 `v0.5.1` et `VoiceKit v0.6.7.2` inchangés : aucun reflashage requis.

## [0.7.1.2] - 2026-12-19

### Corrigé (Fin de lecture TTS « Faire parler le CoreS3 » — QUICK-02B)
- **Traitement accessible des événements audio (`public/js/app.js`)** :
  - Suppression des cas `case 'audio_started'` et `case 'audio_finished'` dupliqués dans le `switch` de `onEvent`, qui rendaient inaccessibles les mises à jour de la démo TTS.
  - Synchronisation immédiate de `state.deviceStatus.audioPlaying` sur `audio_started` (`true`) et `audio_finished` (`false`), tout en préservant `renderLiveOnly()`, les événements de capture, `configSync` et `voicePreview`.
- **Contrôleur de cycle de vie TTS et récupération bornée (`public/js/apps/ttsDemoController.js`, `public/js/views/applicationsView.js`, `public/js/apps/examplesI18n.js`)** :
  - Identifiant local d'essai monotone invalidant promesses, réponses tardives et minuteries obsolètes (aucun identifiant inventé dans le protocole USB).
  - La réponse positive à `test_voice` place l'essai en attente (`waiting`) jusqu'à confirmation réelle (`audio_started` ou `audioPlaying === true`), sans jamais forcer `speaking` ni écraser une fin ou un `STOP` déjà traité.
  - Prévention du double lancement ; `STOP` disponible en préparation, en attente et en lecture, empêchant tout départ différé après `apply_config`.
  - Récupération bornée via `get_status` frais en cas de perte d'événement (`startCheckDelayMs=3000`, `startPollIntervalMs=2000`, `startTimeoutMs=12000`, `finishPollDelayMs=4000`, `finishPollIntervalMs=2500`, `maxStatusErrors=2`, `maxSpeakingDurationMs=180000`) sans jamais simuler une fin réussie sur timeout fixe ni tronquer une longue phrase confirmée active (`audioPlaying === true`).
  - Nettoyage complet des temporisations à la fin, à l'arrêt, à l'erreur, à la sortie de fiche et à la déconnexion ; aucune commande `save_config` pendant la démo.
- **Tests et versioning** :
  - Ajout de `tests/v0712-tts-demo.test.mjs` (8 tests unitaires) et `tests/e2e/studio-v0712.spec.mjs` (7 tests Playwright couvrant 3 phrases de suite sans `get_status`, ancien `audioPlaying=true`, ordre inversé, `STOP`, fin perdue, lecture longue/panne, sortie et reconnexion).
  - Version affichée `v0.7.1.2` dans les éditions locale et statique (`package.json` / `package-lock.json` en `0.7.1+2`). Firmware CoreS3 `v0.5.1` et `VoiceKit v0.6.7.2` inchangés : aucun reflashage requis.

## [0.7.1.1] - 2026-12-19

### Corrigé (Éditeurs interactifs Applications — TTS, STT et Quiz)
- **Contrat d'ouverture de `fieldEditor.open(spec, anchorEl)` (`public/js/simple/sentenceRenderer.js`, `public/js/app.js`)** :
  - Ajout de `resolveFieldEditorSpec(item, { state, caps, onCommit })` pour évaluer les accesseurs dynamiques (`getValue`, `getOptions`, `getMaxLength`, `getHint`) en préservant les propriétés statiques, les valeurs `false` / `0` et le callback `onCommit`.
  - Factorisation de `openApplicationFieldEditor` pour `handleEditTtsField`, `handleEditSttField` et `handleEditQuizField` en transmettant la spécification résolue en premier argument et le bouton d'ancrage DOM en second.
- **Catalogues de voix et de langues (`public/js/views/applicationsView.js`, `public/js/simple/fieldEditor.js`, `public/js/apps/examplesI18n.js`)** :
  - Réutilisation de `resolveCapabilities(state)` (`getVoicesForProvider` et `languages`) dans les démos TTS, STT et Quiz, corrigeant le décalage d'indexation `state.voiceCatalog?.voices?.[provider]` et le repli arbitraire à 2 langues.
  - Recalcul automatique des voix compatibles au changement `OpenAI ↔ Gemini` sans exiger deux clés API pour consulter les listes, et affichage d'un message FR/EN explicite si aucune option n'est disponible.
- **Volume TTS exact (`public/js/views/applicationsView.js`, `public/js/app.js`)** :
  - Passage du pas du curseur de `5` à `1` (`10–100`) et ajout de `formatValue: (v) => \`${v} %\`` pour afficher et conserver exactement des valeurs comme `81 %` sans `undefined` ni `NaN`.
- **Versioning** :
  - Version affichée `v0.7.1.1` dans les éditions locale et statique (`package.json` / `package-lock.json` en `0.7.1+1`). Firmware CoreS3 `v0.5.1` inchangé : aucun reflashage requis.

## [0.6.0] - 2026-12-13

### Ajouté (Web Edition statique HTTPS — double distribution sans duplication)
- **Résolution centralisée des ressources (`public/js/platform/resourceResolver.js`)** :
  - Distinction propre entre `Local Edition` et `Web Edition` via `<meta name="voicekit-runtime" content="local|web">` (aucune détection fragile par nom de domaine).
  - Résolution relative via `new URL(..., document.baseURI)` compatible racine (`/`), sous-répertoire GitHub Pages (`/VoiceKit-Studio/`) et domaine personnalisé.
  - Suppression des dépendances directes à `/api/profiles`, `/api/firmware/catalog`, `/api/firmware/official` et `/vendor/esptool-js/bundle.js` dans `profiles.js`, `firmwareReleaseManager.js`, `firmwareManager.js` et `firmwareFlasher.js`.
- **Détection réelle des capacités navigateur (`public/js/platform/browserCapabilities.js`)** :
  - Vérification de `window.isSecureContext`, `navigator.serial`, `getPorts()` et `requestPort()`.
  - Messages dédiés et élégants si Web Serial est indisponible ou si l'origine n'est pas sécurisée (HTTPS), sans bouton de connexion inutilisable ni erreur JavaScript brute.
- **Chaîne de build, prévisualisation et vérification statique (`tools/build-web.mjs`, `tools/preview-web.mjs`, `tools/verify-web.mjs`)** :
  - `npm run build:web` : génère `dist-web/` de manière reproductible (`buildId` déterministe, `.nojekyll`, `favicon.svg`, `data/profiles.json`, `data/firmware-catalog.json`, `data/version.json`, firmware générique `v0.4.0` validé sans secrets, `esptool-js v0.7.1` + licence Apache-2.0, CSP stricte).
  - `npm run preview:web` : serveur strictement statique sur `dist-web/` (support `--base-path /VoiceKit-Studio`, HTTP 404 garanti sur `/api/*`).
  - `npm run verify:web` : contrôle automatique des fichiers requis, manifestes, tailles/SHA-256, CSP, absence de secrets, absence de `/api/` et de `localhost`/`127.0.0.1`.
- **Interface, pied de page et confidentialité (`public/index.html`, `public/js/views/infoDialog.js`, `public/favicon.svg`)** :
  - Design v0.5.2 intégralement conservé.
  - Pied de page adapté à l'édition (`Web Edition` / `Local Edition`) avec accès discret aux fenêtres **Confidentialité** et **Aide connexion USB**.
- **Préparation du déploiement GitHub Pages (`.github/workflows/deploy-web.yml`)** :
  - Workflow manuel (`workflow_dispatch`) à permissions minimales (`contents: read`, `pages: write`, `id-token: write`), protection anti-concurrence et déploiement exclusif de l'artefact `dist-web/` validé.
- **Tests automatisés et documentation** :
  - **75 / 75 tests unitaires PASS** (`npm test`), incluant `tests/v060-web-edition.test.mjs`.
  - **9 / 9 tests navigateur Web Edition PASS** (`npm run test:web`, `playwright.web.config.mjs`, `WEB-A` à `WEB-I` + `WEB-K` avec captures `1366×768` et `1920×1080`, exécutés exclusivement sur `dist-web/` sous `/VoiceKit-Studio/`).
  - **25 / 25 tests navigateur Local Edition PASS** (`npm run test:e2e`, non-régression complète).
  - Ajout de `docs/WEB_EDITION.md`, `docs/WEB_DEPLOYMENT.md`, `docs/WEB_SECURITY.md`, `docs/QUICK_TEST_V060.md`, `docs/V060_IMPLEMENTATION_REPORT.md` ; mise à jour de `README.md`, `docs/ARCHITECTURE.md`, `docs/FIRST_SETUP.md`, `docs/TEST_PLAN.md` et `start.bat`.

### Notes techniques
- Firmware CoreS3 (`v0.4.0`), protocole USB NDJSON v1, bibliothèque `VoiceKit v0.6.7.2`, audio, sauvegarde automatique et sécurité **non modifiés** : **aucun reflashage ni réinitialisation du CoreS3 requis**.

## [0.5.2] - 2026-12-13

### Ajouté et amélioré (Connexion intelligente)
- **Gestionnaire centralisé de connexion automatique (`public/js/serial/autoConnectManager.js`)** :
  - Machine à états explicite (`IDLE`, `SEARCHING`, `WAITING_FOR_PERMISSION`, `CONNECTING`, `IDENTIFYING`, `LOADING_CONFIGURATION`, `CONNECTED`, `MANUALLY_DISCONNECTED`, `PORT_BUSY`, `FLASHING`, `ERROR`).
  - Reconnexion automatique au démarrage via `navigator.serial.getPorts()` dès qu'un CoreS3 déjà autorisé et compatible est détecté sans ambiguïté — aucun appel automatique à `requestPort()`.
  - Détection du branchement et du débranchement USB à chaud via `navigator.serial.addEventListener('connect' / 'disconnect')`.
  - Respect strict de la déconnexion volontaire (**Mon CoreS3 → Déconnecter**) : aucune reconnexion immédiate avant un clic explicite, un véritable débranchement/rebranchement ou un rechargement de page.
  - Distinction explicite des motifs de déconnexion (`manual`, `unplugged`, `transport_error`, `device_reboot`, `flasher`).
  - Prévention des connexions simultanées et des résultats tardifs par jeton de génération (`attemptGeneration`).
  - Suspension complète pendant le flashage via `SerialPortCoordinator` et reconnexion unique coordonnée après installation (`reconnectAfterFlash`).
- **Identification fiable et sonde en lecture seule (`public/js/serialClient.js`, `public/js/serial/knownDevicesStore.js`)** :
  - Ajout de `probePort()` (commande `hello` uniquement) réutilisant le protocole NDJSON v1 existant sans jamais envoyer de commande de configuration avant identification du firmware `VoiceKit-Studio`.
  - Mémorisation locale strictement non sensible (`deviceId`, `usbVendorId`, `usbProductId`, nom d'affichage connu, fournisseur, version, date) — zéro clé API, mot de passe Wi-Fi ou conversation.
- **Gestion de plusieurs CoreS3 (`public/js/serial/devicePickerDialog.js`)** :
  - Fenêtre élégante intégrée **Choisissez votre CoreS3** lorsque plusieurs appareils compatibles sont présents (aucun choix silencieux ambigu, affichage uniquement des noms et fournisseurs réellement connus ou libellés neutres).
  - Conservation de la session active si un second CoreS3 est branché pendant une connexion en cours.
- **Évolution discrète de l'accueil et gestion des ports occupés (`public/js/views/homeView.js`, `public/js/errors/userMessages.js`)** :
  - Design v0.5.1 intégralement préservé ; textes et animations adaptés aux 5 états réels (En attente, Recherche, Connexion, Lecture, Prêt).
  - Aide discrète lors de la première autorisation navigateur et retour silencieux à l'accueil en cas d'annulation.
  - Message clair en cas de port occupé avec **Réessayer** et **Choisir un autre appareil**, sans jamais proposer de réinstallation firmware ni boucler de manière agressive.
- **Tests automatisés et documentation** :
  - **70 / 70 tests unitaires PASS** (`npm test`), incluant `tests/v052-auto-connect.test.mjs` (dont un test de stabilité sur 50 cycles).
  - **25 / 25 tests navigateur Playwright/Chromium PASS** (`npm run test:e2e`), incluant `tests/e2e/studio-v052.spec.mjs` (`TEST-A` à `TEST-L`) et les captures des états de connexion (`v052-01` à `v052-07`).
  - Ajout de `docs/QUICK_TEST_V052.md` (`QUICK-01`) et `docs/V052_IMPLEMENTATION_REPORT.md` ; mise à jour de `README.md`, `docs/FIRST_SETUP.md`, `docs/ARCHITECTURE.md` et `docs/TEST_PLAN.md`.

### Notes techniques
- Firmware CoreS3 (`v0.4.0`), protocole USB NDJSON v1, bibliothèque `VoiceKit v0.6.7.2`, audio, sauvegarde automatique et sécurité **non modifiés** : **aucun reflashage ni réinitialisation du CoreS3 requis**.

## [0.5.1] - 2026-12-13

### Unifié et amélioré (Interface unifiée)
- **Nouvel en-tête à navigation intégrée (`public/index.html`, `public/js/app.js`, `public/js/views/viewRouter.js`)** :
  - Navigation horizontale sobre centrée sur deux vues lorsque le CoreS3 est connecté et configuré : **Mon assistant** (vue par défaut) et **Mon CoreS3** (soulignement fin `#E1FF67`, sans boutons capsules ni roue dentée).
  - Conservation d'un accès **Installation & récupération** dans l'en-tête lorsque le CoreS3 est déconnecté.
  - Changement de vue purement visuel : n'interrompt pas la connexion USB, ne réinitialise aucun paramètre, ne déclenche aucune sauvegarde inutile, et n'est jamais forcé vers **Mon assistant** par un événement USB.
  - Maintien du contrôle d'une conversation active depuis **Mon CoreS3** via une barre discrète dédiée (interruption **STOP** / **TERMINER** / **ANNULER**).
- **Vue « Mon assistant » repensée en deux colonnes (`public/js/views/studioView.js`, `public/css/simple-mode.css`)** :
  - Disposition équilibrée ~60 % (phrases interactives + statut discret de sauvegarde automatique) / ~40 % (représentation fidèle du CoreS3 4:3 en HTML/CSS/SVG local + bouton principal **🎙 PARLER** dessous).
  - Suppression du grand panneau horizontal sous les phrases et adoucissement des soulignements pointillés des mots modifiables.
- **Nouvelle page intégrée « Mon CoreS3 » (`public/js/views/deviceView.js`)** :
  - Remplace entièrement la fenêtre modale « Paramètres avancés » et ses 5 onglets.
  - Trois groupes principaux en phrases naturelles : **Connexions** (USB + *Déconnecter*, nom du réseau Wi-Fi cliquable, qualité de réception sans dBm), **Services IA** (OpenAI / Gemini avec identification discrète du fournisseur actif, ajout/modification/suppression sans jamais réafficher une clé ni basculer automatiquement le fournisseur), **Mes assistants** (profil actif distingué du nom de l'assistant, création, gestion, import/export, restauration).
  - Éditeurs contextuels centrés qui préservent le focus et la saisie en cours lors des événements USB, avec reprise automatique après autorisation physique USB sur le CoreS3.
  - Trois sections techniques repliables en accordéon, fermées par défaut : **Maintenance et mises à jour** (distinction claire entre Application Web `v0.5.1`, Firmware CoreS3 détecté et Bibliothèque VoiceKit), **Diagnostic** (sans mise à jour DOM inutile quand fermé) et **Réinitialisation** (explications des conséquences, confirmations explicites, rouge réservé à la réinitialisation complète).
- **Tests automatisés, validation visuelle et documentation** :
  - **61 / 61 tests unitaires PASS** (`npm test`), incluant `tests/v051-unified-interface.test.mjs`.
  - **13 / 13 tests navigateur Playwright/Chromium PASS** (`npm run test:e2e`), incluant `tests/e2e/studio-v051.spec.mjs` et les captures visuelles obligatoires (`1366×768`, `1920×1080`, `2560×1440`).
  - Ajout de `docs/QUICK_TEST_V051.md` (`QUICK-01`) et `docs/V051_IMPLEMENTATION_REPORT.md`.

### Notes techniques
- Firmware CoreS3 (`v0.4.0`), protocole USB NDJSON v1 et bibliothèque `VoiceKit v0.6.7.2` **non modifiés** : **aucun reflashage ni réinitialisation du CoreS3 requis**.

## [0.5.0.1] - 2026-12-13

### Corrigé (Corrective UI & USB Stability)
- **Rendu des phrases interactives du Studio (`public/js/views/studioView.js`)** :
  - Correction de la signature d'appel à `renderSentence()` (`{ state, caps, onEdit, onAction }` au lieu des arguments positionnels incompatibles) qui provoquait `TypeError: Cannot read properties of undefined (reading 'draftConfig')`, masquait toutes les phrases interactives et empêchait l'initialisation complète du bouton **🎙 PARLER**.
  - Affichage direct des valeurs réelles du CoreS3 sur toutes les phrases interactives (nom, fournisseur, langue, voix + prévisualisation, volume, personnalité, longueur, instructions personnalisées).
- **Isolation stricte des erreurs dans la boucle série (`public/js/serialClient.js`, `public/js/app.js`)** :
  - Séparation rigoureuse dans `startReadLoop()` entre les ruptures physiques du transport USB, les erreurs de décodage, les erreurs de protocole et les exceptions des callbacks applicatifs (`onEvent`, `onFirmwareLog`, `onCommandMetric`, `onLateResponse`, `onConnectionChange`).
  - Une exception applicative ou de rendu ne ferme plus le port USB, ne génère plus de faux débranchement (`unplugged`), est journalisée (sans secrets) dans les diagnostics développeur via `onCallbackError` et laisse la boucle traiter les trames suivantes.
  - Suppression de l'attente de 250 ms lorsque `cleanupTransport()` est déclenché depuis `startReadLoop()` sur un vrai débranchement USB.
- **Stabilisation de la connexion progressive (`public/js/views/viewRouter.js`, `homeView.js`, `app.js`)** :
  - Ajout de l'état transitoire explicite `Lecture de votre CoreS3…` (`deviceLoadState = 'loading'`) entre la connexion USB et l'affichage de **Configuration** ou **Studio** : un CoreS3 déjà configuré n'affiche plus brièvement la page Configuration.
  - En cas d'échec de lecture initiale (`deviceLoadState = 'error'`), affichage d'une erreur compréhensible avec **Réessayer** sans proposer de réinstallation du firmware ni ouvrir le Studio avec des valeurs fictives.
- **Correction des états incohérents (`viewRouter.js`, `app.js`, `configSyncController.js`)** :
  - **Wi-Fi** : priorité à `deviceStatus.wifiConnected` (actualisé en temps réel par `wifi_changed` / `status_changed`) sur un ancien `setupStatus.wifiConnected`, avec synchronisation complète de l'en-tête et du Studio.
  - **Fournisseur IA** : conservation du fournisseur réellement sélectionné lorsque Gemini et OpenAI sont tous deux configurés.
  - **Configuration terminée** : `setupJustCompleted` réservé exclusivement au parcours initial (les modifications Wi-Fi / clés API depuis **Paramètres avancés** ne renvoient plus à la page Configuration).
  - **Sauvegarde** : aucun échec de `save_config` ignoré silencieusement ; confirmation stricte sur `resp.ok && resp.data?.persisted === true`.
- **Correction des conflits CSS `[hidden]` et raffinement visuel (`public/css/simple-mode.css`, `homeView.js`, `public/index.html`)** :
  - Correction du bandeau orange vide (`.vk-studio-issue[hidden]`) et des éléments `[hidden]` masqués par `display: flex` / `inline-block` (`#header-status-group`, `#btn-advanced-dot`, `#vk-toast`) via `[hidden] { display: none !important; }`.
  - Palette plus sobre et sombre (réduction de la dominance turquoise, accent `#E1FF67` conservé), représentation épurée du CoreS3 sans faux boutons physiques, priorité visuelle aux phrases interactives du Studio, ajout d'un favicon SVG local.
- **Tests automatisés et documentation** :
  - **58 / 58 tests unitaires PASS** (`npm test`), incluant `tests/v0501-stability.test.mjs`.
  - **9 / 9 tests navigateur Playwright/Chromium PASS** (`npm run test:e2e`, `tests/e2e/studio-v0501.spec.mjs`) couvrant TEST-A à TEST-H (avec transport série simulé isolé dans `tests/e2e/mockSerialHarness.js`, zéro mode démo dans l'application).
  - Ajout de `docs/QUICK_TEST_V0501.md` (`QUICK-01`).

### Notes techniques
- Correspondance SemVer npm dans `package.json` : `0.5.0+1` ↔ `v0.5.0.1`.
- Firmware CoreS3 (`v0.4.0`) et bibliothèque `VoiceKit v0.6.7.2` **non modifiés** : **aucun reflashage du CoreS3 requis**.

## [0.5.0] - 2026-12-13

### Simplifié et repensé (Simplicité)
- **Nouvelle architecture 3 vues automatiques (`public/js/views/viewRouter.js`, `homeView.js`, `setupView.js`, `studioView.js`)** :
  - **Accueil** : interface épurée lorsque le CoreS3 est déconnecté, avec représentation du CoreS3, une seule action principale **Connecter mon CoreS3**, et accès discret à l'installation/récupération du firmware et aux paramètres avancés (`⚙`).
  - **Détection automatique (CAS A à CAS E)** : distinction fiable entre appareil silencieux (jamais de flashage automatique), firmware incompatible, configuration incomplète, appareil prêt (accès direct Studio) et problème réseau temporaire (jamais confondu avec une configuration absente).
  - **Configuration progressive sur une page unique** : remplacement de l'assistant modal en 5 étapes par une seule page (Wi-Fi → Intelligence artificielle → *Votre assistant est prêt !* → **Essayer mon assistant**). Reprise automatique après autorisation tactile sur le CoreS3 (`Touchez Configuration USB sur votre CoreS3.`).
  - **Studio épuré à phrases interactives** : suppression des 7 onglets et des boutons redondants (**Appliquer**, **Enregistrer**, **Restaurer**). Clic direct sur les mots jaune-vert (nom, service IA, langue, voix + prévisualisation, volume, personnalité, concision, instructions), bouton central **🎙 PARLER** / **TERMINER** / **ANNULER** / **STOP** et retours clairs (*Prêt*, *Je vous écoute…*, *Je réfléchis…*, *Réponse en cours…*).
- **Sauvegarde automatique temporisée (`public/js/configSyncController.js`)** :
  - Application en RAM puis sauvegarde persistante (`save_config`) temporisée à ~2 secondes après la dernière modification, uniquement après confirmation réelle du CoreS3.
  - Aucune écriture flash inutile si les valeurs reviennent à l'état sauvegardé ; protection contre les sauvegardes concurrentes, réponses tardives et conversations en cours ; conservation du brouillon en cas de déconnexion (sans secrets).
- **Paramètres avancés centralisés sous `⚙` (`public/js/views/advancedSettingsDialog.js`)** :
  - Regroupement en 5 rubriques : **Connexion**, **Assistants et profils**, **Maintenance**, **Diagnostic**, **Réinitialisation** (avec confirmations explicites).
- **Messages d'erreur compréhensibles (`public/js/errors/userMessages.js`)** :
  - Distinction claire des erreurs de câble/port, Wi-Fi, authentification API, quota et indisponibilité, avec action réparable directe et zéro exposition de secrets.
- **Installation VoiceKit simplifiée (`public/js/firmware/firmwareDialog.js`)** :
  - Progression en 4 étapes lisibles (*Préparation*, *Installation*, *Vérification*, *Redémarrage*) et reconnexion automatique ou bouton **Reconnecter mon CoreS3**.
- **Tests et documentation** :
  - **53 / 53 tests automatisés PASS** (`npm test`), incluant `tests/v050-simplicity.test.mjs`.
  - Nouveau guide rapide matériel : `docs/QUICK_TEST_V050.md` (3 tests essentiels) ; mise à jour de `README.md`, `docs/FIRST_SETUP.md`, `docs/ARCHITECTURE.md`.

### Notes techniques
- Aucune modification du firmware CoreS3 (`v0.4.0`), du protocole USB NDJSON v1 ni de la bibliothèque `VoiceKit v0.6.7.2` : **aucun reflashage du CoreS3 requis** pour passer de la v0.4.0 à la v0.5.0.

## [0.4.0] - 2026-12-13

### Ajouté et amélioré (Easy Installation & Configuration)
- **Firmware générique sans secrets (`firmware/`, `m5stack-cores3-generic`)** :
  - Nouvel environnement PlatformIO `m5stack-cores3-generic` (`-DVOICEKIT_GENERIC_FIRMWARE=1`, `-Iinclude-generic`) excluant totalement `secrets.h` et `secrets.example.h`.
  - Nouveau gestionnaire persistant d'identifiants `CredentialsManager` (namespace NVS `vkcreds` séparé de `vkstudio`, champs vides non destructifs, modification individuelle Gemini/OpenAI, suppression explicite).
  - Nouveau `SetupManager` : gestion Wi-Fi externe non bloquante (`WiFi.persistent(false)`), scan Wi-Fi 2,4 GHz asynchrone, test Wi-Fi avec repli automatique vers l'ancien réseau, test HTTPS réel des clés Gemini et OpenAI sur tâche FreeRTOS dédiée, et autorisation physique tactile sur le CoreS3 pour les opérations sensibles USB.
  - Écran d'accueil initial 320×240 (`Bienvenue !`, `[ Configuration USB ]`, `[ AUTORISER ]`) sur le CoreS3 avec retour automatique à l'interface vocale autonome après configuration.
  - Extension du protocole NDJSON v1 : `get_setup_status`, `scan_wifi`, `test_wifi`, `configure_wifi`, `test_provider`, `configure_provider`, `clear_provider`, `clear_credentials`, `restart_device` + `deviceId` dans `hello` + capacités dans `get_capabilities`.
- **Synchronisation centrée CoreS3 et comparaison visuelle (`public/js/sync/*`)** :
  - Chargement automatique silencieux des réglages du CoreS3 à la connexion lorsqu'aucune modification volontaire n'a été faite sur le PC.
  - Comparaison métier normalisée indépendante de l'ordre des propriétés JSON, purge automatique des modifications annulées, détection de changement de CoreS3 (`deviceId`) et fusion contrôlée 3-voies.
  - Nouvelle fenêtre responsive « Quelle configuration veux-tu utiliser ? » affichant uniquement les différences en français (zéro secret, zéro nom JSON, aperçu dépliable pour les instructions longues) avec **Garder les réglages du CoreS3**, **Utiliser les réglages du PC** et **Annuler** (mise en pause de l'auto-sync).
- **Fenêtre Firmware simplifiée et paquet générique (`public/js/firmware/*`, `tools/build-generic-firmware.mjs`, `server.js`)** :
  - Nouvelle commande `npm run firmware:build:generic` avec vérification binaire anti-fuite de secrets et génération dans `firmware-packages/generic/`.
  - Détection automatique du paquet générique local (`/api/firmware/catalog`) et vérification GitHub Releases (`calmtechnology-ch/VoiceKit-Studio`) sans jeton personnel.
  - Vue principale épurée autour de 5 états réels (À jour, Mise à jour disponible, Première installation, Version inconnue, Indisponible) et outils développeur déplacés dans **Options avancées**.
- **Assistant de première configuration, onglet Connexion et Réinitialisation (`public/js/setup/*`, `public/js/simple/simpleView.js`)** :
  - Assistant guidé en 5 étapes (Bienvenue, Wi-Fi, Service IA, Personnalité, Première conversation) avec reprise après interruption.
  - Onglet **Connexion** repensé autour de Wi-Fi (scan réel CoreS3), Services IA (Gemini / OpenAI) et Informations techniques repliables.
  - Section **Réinitialiser mon CoreS3** dans **Avancé** (3 opérations distinctes avec confirmation).
  - Filtrage défensif des secrets dans les journaux (`sanitizeLogText`).
- **Tests et documentation** :
  - **43 / 43 tests automatisés PASS** (`npm test`).
  - Nouvelle documentation : `FIRST_SETUP.md`, `CREDENTIALS_SECURITY.md`, `GENERIC_FIRMWARE.md`, `CONFIG_SYNCHRONIZATION.md`, `QUICK_TEST_V040.md`, `V040_MIGRATION_ANALYSIS.md`, `V040_IMPLEMENTATION_REPORT.md`.

## [0.3.0] - 2026-12-13

### Ajouté et amélioré (Unified Studio & Web Flasher)
- **Interface unique unifiée (`public/index.html`, `public/css/simple-mode.css`, `public/js/app.js`)** :
  - Suppression complète du mode Expert (`public/js/ui.js`, `public/css/style.css`, `#expert-shell`, sélecteur Simple/Expert) après migration de toutes ses fonctions utiles dans les 7 onglets et leurs sections dépliables.
  - Suppression complète du bouton **Essayer** ; panneau principal simplifié à `[ PARLER ] [ Enregistrer ] [ Restaurer ]` + bouton contextuel `Réessayer` uniquement en cas d'erreur de communication.
  - Nouvel en-tête compact sur une ligne intégrant le bouton **⚡ Firmware** (accessible en permanence, même hors connexion) avec icône SVG locale.
- **Application automatique en RAM et correction du timeout `apply_config` (`public/js/configSyncController.js`, `public/js/serialClient.js`, `public/js/diagnostics.js`)** :
  - Contrôleur centralisé de synchronisation avec validation locale, regroupement (coalescing), debounce configurable, une seule requête en vol, protection contre les réponses obsolètes et différé automatique pendant une interaction vocale active.
  - Délais adaptés à la nature des commandes (reconnexion TLS/WebSocket VoiceKit jusqu'à 16 s), prise en compte des réponses tardives, récupération contrôlée (`get_status` + `get_config`) sans écrasement du brouillon local et mesure des durées de commandes dans les diagnostics.
  - États de synchronisation lisibles (`Prêt`, `Mise à jour en cours…`, `Modifications actives`, `Modifications non enregistrées`, `Enregistré`, `Reconnexion en cours…`, `Redémarrage nécessaire`, `Hors connexion`, `Synchronisation impossible`) et disparition automatique des notifications temporaires.
- **Flasheur Web intégré et outil de packaging (`public/js/firmware/*`, `public/css/firmware.css`, `tools/build-firmware-package.mjs`)** :
  - Intégration locale de `esptool-js@0.7.1` (Apache-2.0) servie par `server.js` sans CDN, chargement différé à l'ouverture de la fenêtre Firmware.
  - Processus guidé en 6 étapes avec partage exclusif du port USB (`serialPortCoordinator.js`), détection réelle ESP32-S3, validation SHA-256 et plages mémoire (protection NVS en mode Mise à jour), progression réelle 0–100 % en octets, vérification MD5 et reconnexion `hello`.
  - Commande développeur `npm run firmware:build` extrayant les offsets vérifiés de PlatformIO et générant les paquets personnels exclusivement dans `firmware-packages/local/` (exclu de Git).
- **Personnalité, instructions et profils personnalisés (`public/js/simple/*`, `public/js/profiles.js`)** :
  - Nouvelle formulation naturelle (`Mon assistant est [Oscar, mon assistant personnel ▾].`), menu de profils structuré et bouton `[ + Créer un profil ]`.
  - Gestion complète des profils personnalisés sur ce PC (création, mise à jour, duplication, renommage, suppression avec confirmation, import/export JSON sans secrets) avec protection des 6 profils d'origine.
  - Bloc compact d'instructions personnalisées (aligné à gauche, 17 px, max 3 lignes + `Voir la suite` + bouton explicite `✎ Modifier`).
- **Tests automatisés et documentation** :
  - Extension de la suite de tests : **31 / 31 tests automatisés PASS** (`npm test`).
  - Ajout de `docs/V030_MIGRATION_ANALYSIS.md`, `docs/WEB_FLASHER.md`, `docs/FIRMWARE_PACKAGING.md`, `docs/QUICK_TEST_V030.md` et `docs/V030_IMPLEMENTATION_REPORT.md`.

### Notes techniques
- Firmware CoreS3 inchangé (`v0.1.0.2` / `VoiceKit v0.6.7.2`) : aucun reflashage imposé pour passer à VoiceKit Studio v0.3.0.

## [0.2.0.1] - 2026-12-13

### Corrigé et amélioré (Simple Mode UX Improvements)
- **Correction de la cascade CSS et des contrastes (`public/css/simple-mode.css`)** :
  - Remplacement de `.vk-main button` (spécificité `0,1,1`) par `:where(.vk-main) :where(button)` (spécificité `0,0,0`) afin que les paramètres interactifs `.vk-field` (`#E1FF67`), les boutons principaux `.vk-btn-primary` (`#163B36` sur `#E1FF67`), l'onglet actif et les icônes inline conservent leurs couleurs exactes sans `!important`.
  - Ajout explicite de la classe secondaire `.vk-btn-ghost` sur le bouton **Déconnecter** lors de la connexion USB (`simpleView.js`), garantissant un rendu translucide arrondi et lisible.
- **Nouvel en-tête compact (`public/index.html`, `public/css/simple-mode.css`)** :
  - Suppression complète du sélecteur de profil `<select>` de l'en-tête.
  - Disposition sur une seule ligne (CSS Grid 3 zones : logo + badge `v0.2.0.1` à gauche, `[ Simple | Expert ]` au centre, pastilles `● CoreS3` / `● Wi-Fi` avec RSSI en infobulle + bouton `Connecter` / `Déconnecter` à droite) pour une hauteur cible de 65 à 85 px sur ordinateur.
- **Sélecteur de profil intégré dans l'onglet Personnalité (`public/js/simple/profileHelper.js`, `sentenceDefinitions.js`, `fieldEditor.js`)** :
  - Le profil devient le premier mot interactif de la phrase (*« Je veux que mon assistant soit [un conteur ▾]. »*), alimenté par le gestionnaire `profilesManager` existant avec des formulations françaises naturelles et un menu contextuel enrichi (coche `✓`, nom, courte description).
  - Confirmation in-app uniquement si des modifications manuelles non enregistrées risquent d'être écrasées ; indicateur discret `Profil <nom> modifié` sans jamais altérer les fichiers JSON d'origine ni déclencher d'envoi USB ou de sauvegarde NVS automatique.
- **Simplification ergonomique de tous les onglets et aide contextuelle `ⓘ`** :
  - **Conversation** : phrase épurée (fournisseur, langue, voix lisible `Alloy`/`Kore`, écoute réelle, ton) + section dépliable `Style et accent`.
  - **Écoute** : suppression des termes techniques (`RMS`, `ms`) de la vue principale ; déclenchement unique en texte normal ; filtrage du silence `normal` / `personnalisé` (sans inventer de seuils arbitraires ni écraser les valeurs personnalisées) + section dépliable `Réglages détaillés`.
  - **Audio** : formulation naturelle sans jargon (`TTS`, `ES7210`, `AW88298`), bouton `Tester le haut-parleur`.
  - **Actions** : message clair et aperçu non interactif identifié.
  - **Connexion** : langage naturel adapté à l'état réel ; informations techniques (RSSI, versions, protocole, session, modèles, note `secrets.h`) regroupées dans `Informations techniques`.
  - **Avancé** : sections dépliables dédiées (`Réglages détaillés du microphone`, `Instructions système`, `Diagnostics`, `Mémoire`, `Journaux`, `Import, export et restauration`) et accès direct au mode Expert.
  - **Aide contextuelle `ⓘ`** : remplacement des longs paragraphes techniques permanents par un bouton `ⓘ` ouvrant une explication courte avec section `En savoir plus`.
  - **Langage et pied de page** : tutoiement cohérent dans tout le mode Simple, infobulles précises sur `Essayer` / `Enregistrer` / `Restaurer`, pied de page épuré (`VoiceKit Studio v0.2.0.1 — CalmTechnology`).
- **Tests automatisés et documentation v0.2.0.1** :
  - Extension de `tests/interactive-config.test.mjs` : **23/23 tests automatisés passants** (`npm test`).
  - Création de `docs/QUICK_TEST_V0201.md` (`UX-01` à `UX-06`) et `docs/V0201_IMPLEMENTATION_REPORT.md`.

### Notes techniques
- Aucune modification du firmware (`v0.1.0.2`), de `VoiceKit v0.6.7.2` ni du protocole USB NDJSON : aucun reflashage du CoreS3 requis.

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
