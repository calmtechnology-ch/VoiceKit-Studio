# Rapport d'implémentation — VoiceKit Studio v0.5.2 « Connexion intelligente »

**Version cible :** `v0.5.2`  
**Version firmware requise :** `v0.4.0` (inchangée, `VoiceKit v0.6.7.2`, protocole NDJSON v1) — **aucun reflashage ni réinitialisation du CoreS3 requis**.

---

## 1. Résumé des modules ajoutés et modifiés

- **`public/js/serial/autoConnectManager.js`** *(nouveau)* : gestionnaire centralisé de connexion intelligente avec machine à états explicite (`IDLE`, `SEARCHING`, `WAITING_FOR_PERMISSION`, `CONNECTING`, `IDENTIFYING`, `LOADING_CONFIGURATION`, `CONNECTED`, `MANUALLY_DISCONNECTED`, `PORT_BUSY`, `FLASHING`, `ERROR`).
- **`public/js/serial/knownDevicesStore.js`** *(nouveau)* : stockage local strictement non sensible (`deviceId`, `usbVendorId`, `usbProductId`, nom d'affichage connu, fournisseur, version, carte, date). Zéro clé API, mot de passe Wi-Fi ou conversation.
- **`public/js/serial/devicePickerDialog.js`** *(nouveau)* : fenêtre modale élégante **Choisissez votre CoreS3** pour les situations multi-appareils ambiguës.
- **`public/js/serialClient.js`** : ajout de la sonde en lecture seule `probePort()` (commande `hello` uniquement, protocole NDJSON v1 réutilisé sans duplication), transmission du port dans les événements de déconnexion et suivi des phases d'ouverture/identification.
- **`public/js/app.js`** : intégration complète de `autoConnectManager` et `devicePickerDialog`, coordination stricte avec `SerialPortCoordinator` et `firmwareDialog.js` (`reconnectAfterFlash`), gestion de la déconnexion volontaire et du redémarrage volontaire.
- **`public/js/views/homeView.js`**, **`public/js/errors/userMessages.js`**, **`public/index.html`**, **`public/css/simple-mode.css`** : conservation intégrale du design v0.5.1, adaptation des textes et animations aux 5 états de connexion, aide discrète pour la première autorisation, message clair de port occupé (**Réessayer** + **Choisir un autre appareil**) et style modal du sélecteur multi-CoreS3.
- **Tests et documentation** : `tests/v052-auto-connect.test.mjs`, extension de `tests/e2e/mockSerialHarness.js`, `tests/e2e/studio-v052.spec.mjs` (`TEST-A` à `TEST-L`), captures `v052-01` à `v052-07`, `docs/QUICK_TEST_V052.md`, `README.md`, `CHANGELOG.md`, `docs/FIRST_SETUP.md`, `docs/ARCHITECTURE.md`, `docs/TEST_PLAN.md`.

---

## 2. Comment un appareil est reconnu

1. **Ports déjà autorisés** : au chargement, VoiceKit Studio appelle `navigator.serial.getPorts()` (jamais `requestPort()` automatiquement).
2. **Filtrage prudent des candidats** : `isReasonableSerialCandidate()` inspecte `port.getInfo()` pour écarter les périphériques USB manifestement étrangers tout en conservant les VID compatibles ESP32-S3 / M5Stack (`0x303A`, `0x10C4`, `0x1A86`, `0x0403`) ainsi que tout VID précédemment mémorisé. Aucune valeur `COMx` n'est jamais codée en dur.
3. **Identification réelle du firmware** : un VID/PID ne suffit jamais à déclarer un CoreS3 compatible. Chaque candidat est identifié par la commande NDJSON en lecture seule `hello` et doit répondre `firmware === "VoiceKit-Studio"`. Aucune commande de configuration ou de modification n'est envoyée avant cette validation.
4. **Mémorisation non sensible** : après lecture de la configuration, `knownDevicesStore` associe `deviceId` (fourni par le firmware) aux métadonnées d'affichage non sensibles (`assistantName`, `provider`, `firmwareVersion`).

---

## 3. Comment plusieurs CoreS3 sont distingués

- **CAS A (1 seul CoreS3 compatible autorisé)** : connexion automatique directe.
- **CAS B (plusieurs ports autorisés mais 1 seul compatible VoiceKit Studio)** : la sonde en lecture seule `probePort()` (commande `hello` uniquement) écarte les périphériques incompatibles ou silencieux, puis connecte automatiquement l'unique CoreS3 compatible.
- **CAS C (plusieurs CoreS3 compatibles simultanés)** : aucun choix silencieux n'est effectué. Le sélecteur intégré **Choisissez votre CoreS3** présente chaque appareil avec son nom et fournisseur réellement connus via `deviceId` (ex. *Oscar — Assistant OpenAI*, *Luna — Assistant Gemini*) ou un libellé neutre (*CoreS3 1*, *CoreS3 2*) si l'appareil n'a jamais été vu — aucun nom n'est jamais inventé.
- **CAS D (second CoreS3 branché pendant une session active)** : la connexion active est conservée sans jamais basculer automatiquement.

---

## 4. Dans quelles situations le sélecteur natif (`requestPort()`) reste nécessaire

- **Première utilisation** sur un navigateur ou une origine Web donnée (aucune autorisation Web Serial enregistrée).
- **Révocation des permissions** série par l'utilisateur dans les paramètres de Chrome/Edge, ou changement de navigateur / d'origine Web (d'où l'importance de conserver `http://127.0.0.1:3000`).
- **Nouvel appareil jamais autorisé** (ou redémarrage après flashage reconnu comme nouveau périphérique USB par Windows).
- **Action volontaire « Choisir un autre appareil »** (depuis l'alerte de port occupé, l'accueil après déconnexion manuelle ou le sélecteur multi-CoreS3).

---

## 5. Protections contre les connexions multiples et conflits

- **Jeton de génération (`attemptGeneration`)** : chaque nouvelle tentative incrémente un compteur ; tout résultat tardif d'une tentative antérieure est ignoré et ne peut jamais écraser l'état courant.
- **Verrou anti-concurrence (`connectInFlight`)** : empêche toute tentative simultanée ; un seul lecteur et un seul écrivain actifs dans `serialClient.js`.
- **Enregistrement unique des écouteurs USB** : garde `started` dans `autoConnectManager.start()` et nettoyage symétrique dans `destroy()`.
- **Déconnexion volontaire respectée** : `disconnectManual()` positionne `manualDisconnectActive` et mémorise le port concerné pour bloquer toute reconnexion immédiate, jusqu'à un clic explicite, un vrai débranchement suivi d'un rebranchement ou un rechargement de page.
- **Coordination stricte avec le flashage** : `SerialPortCoordinator` suspend immédiatement toute tentative et tout événement `connect` dès `owner === 'flashing'`. Après flashage, la reconnexion passe par un point d'entrée unique (`reconnectAfterFlash()`).
- **Port occupé sans boucle agressive** : bascule immédiatement en état `PORT_BUSY` avec message clair et boutons **Réessayer** / **Choisir un autre appareil**, sans jamais proposer de réinstallation firmware.

---

## 6. Résultats réels des tests

### Tests automatisés (exécutés et validés)
- **Tests unitaires (`npm test`)** : **70 / 70 PASS** (incluant les 9 tests `tests/v052-auto-connect.test.mjs`, dont le test de stabilité sur 50 cycles).
- **Tests navigateur Playwright/Chromium (`npm run test:e2e`)** : **25 / 25 PASS** :
  - `tests/e2e/studio-v0501.spec.mjs` : 9 / 9 PASS (stabilité v0.5.0.1 préservée).
  - `tests/e2e/studio-v051.spec.mjs` : 4 / 4 PASS (interface unifiée v0.5.1 préservée).
  - `tests/e2e/studio-v052.spec.mjs` : 12 / 12 PASS (`TEST-A` à `TEST-L`, incluant 50 cycles connexion/déconnexion + vérification vocale).
- **Captures visuelles produites** dans `tests/e2e/screenshots/` :
  - `v052-01-waiting.png` (accueil première utilisation)
  - `v052-02-permission-hint.png` (aide discrète pendant autorisation navigateur)
  - `v052-03-connecting.png` (état transitoire connexion / vérification)
  - `v052-04-ready-auto.png` (ouverture automatique directe de **Mon assistant**)
  - `v052-05-port-busy.png` (port occupé avec **Réessayer** et **Choisir un autre appareil**)
  - `v052-06-multi-picker.png` (sélecteur intégré multi-CoreS3 Oscar / Luna)
  - `v052-07-disconnected-unplug.png` (retour accueil après débranchement physique)

### Validation matérielle physique
- **`docs/QUICK_TEST_V052.md` (`QUICK-01 — Connexion transparente`)** : **`NON TESTÉ`** (à exécuter sur M5Stack CoreS3 physique connecté sous Windows 11 avec Chrome/Edge).

---

## 7. Limitations connues de Web Serial

- Les autorisations Web Serial sont gérées exclusivement par le navigateur (Chrome / Edge) et liées à l'**origine Web exacte** (`http://127.0.0.1:3000`). Utiliser une autre origine (ex. `localhost` ou un autre port) exige une nouvelle autorisation.
- Web Serial n'expose ni le numéro de port `COM` Windows, ni le nom de l'application tierce qui verrouille un port occupé, ni systématiquement un numéro de série USB individuel : l'identification individuelle repose donc sur la réponse `hello` (`deviceId`) du firmware VoiceKit Studio.
- Sous Windows 11, un changement de port USB physique ou un passage par le mode bootloader (`esptool-js`) peut parfois être considéré par le système comme un nouvel appareil nécessitant une sélection manuelle ponctuelle.
