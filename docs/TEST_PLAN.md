# Plan de validation — VoiceKit-Studio v0.6.0

> **Note v0.6.0 (Web Edition)** :
> - Tests automatisés Web Edition : `npm run build:web`, `npm run verify:web`, `npm run test:web` (`tests/e2e-web/web-edition.spec.mjs`, couvrant `WEB-A` à `WEB-I` et `WEB-K` exclusivement sur `dist-web/` sous `/VoiceKit-Studio/`), `npm test` (75 tests unitaires) et `npm run test:e2e` (25 tests Local Edition).
> - Test matériel rapide unique avant publication : **[docs/QUICK_TEST_V060.md](QUICK_TEST_V060.md)** (`QUICK-01`).
> - Rapport de validation complet : **[docs/V060_IMPLEMENTATION_REPORT.md](V060_IMPLEMENTATION_REPORT.md)**.

> **Note v0.2.0.1** : Pour la campagne de validation UX rapide de la mise à jour `v0.2.0.1`, utiliser en priorité **[docs/QUICK_TEST_V0201.md](QUICK_TEST_V0201.md)** (`UX-01` à `UX-06`). La campagne complète `v0.2.0` reste disponible dans **[docs/QUICK_TEST_V020.md](QUICK_TEST_V020.md)** (`QUICK-01` à `QUICK-10`). Les contrôles `v0.1.0.x` ci-dessous restent conservés pour suivi.

> **Règle de sincérité** : Tous les tests matériels ci-dessous qui n'ont pas encore été exécutés sur le CoreS3 physique restent marqués **`NON TESTÉ`**. Les validations QUICK-01 à QUICK-05 réussies sur v0.1.0.1 sont conservées pour suivi, et la validation matérielle reprendra avec `UX-01` à `UX-05` puis `QUICK-06`.

## 0. Tests de validation matérielle ciblée (v0.1.0.2)

### UX-01 — Bouton contextuel unique sur le CoreS3 dans tous les états
- **Prérequis** : Firmware VoiceKit-Studio v0.1.0.2 flashé sur le CoreS3.
- **Manipulation exacte** : Observer l'écran tactile 320×240 au démarrage (`CONNEXION...`), à l'état prêt (`PARLER` vert), pendant la capture (`TERMINER` bleu), pendant le traitement (`ANNULER` orange) et pendant la réponse vocale (`STOP` rouge). Maintenir le doigt appuyé sur le bouton lors d'une transition d'état.
- **Résultat attendu** : Un seul grand bouton contextuel (296×70 px) est affiché dans tous les états ; aucun deuxième bouton `STOP` n'apparaît ; aucune information technique interne (`RESTITUTION_EN_COURS`) n'est affichée sur l'écran principal ; un appui maintenu ne déclenche pas l'action de l'état suivant.
- **Statut** : `NON TESTÉ`

### UX-02 — Bandeau global unique (Essayer, Enregistrer, Restaurer) sans doublons
- **Prérequis** : CoreS3 connecté dans Chrome/Edge sur `http://127.0.0.1:3000`.
- **Manipulation exacte** : Parcourir toutes les rubriques (Tableau de bord, Intelligence artificielle, Voix et langue, Personnalité, Audio, Interaction, Profils) et faire défiler les pages longues.
- **Résultat attendu** : Le bandeau supérieur reste accessible pendant le défilement avec exactement les trois commandes globales (`Essayer`, `Enregistrer`, `Restaurer`), l'indicateur d'état unique sans termes techniques (`RAM`/`NVS`), le bouton `Déconnecter` séparé visuellement, et aucun bouton `Appliquer` ou `Enregistrer` redondant dans les pages.
- **Statut** : `NON TESTÉ`

### UX-03 — Écoute directe d'une voix modifiée sans cliquer sur Essayer
- **Prérequis** : CoreS3 connecté, état `PRET`. Modifier aussi un champ dans « Personnalité » (ex. nom de l'assistant) sans cliquer sur `Essayer`.
- **Manipulation exacte** : Aller dans « Voix et langue », sélectionner une autre voix (ex. `Puck` ou `Aoede`) et cliquer directement sur **« Écouter sur le CoreS3 »** sans cliquer sur `Essayer`.
- **Résultat attendu** : L'interface affiche `Préparation de la voix…`, applique temporairement la voix, attend la disponibilité effective de la session, affiche `Lecture en cours…`, prononce la phrase avec la nouvelle voix (avec `STOP` accessible immédiatement), n'enregistre rien de façon permanente et conserve la modification en attente dans « Personnalité ».
- **Statut** : `NON TESTÉ`

### UX-04 — Essayer puis Restaurer la configuration enregistrée
- **Prérequis** : CoreS3 connecté avec une configuration enregistrée connue.
- **Manipulation exacte** : Modifier un réglage (ex. volume ou voix), cliquer sur **« Essayer »** (vérifier le badge bleu `Essai en cours`), puis cliquer sur **« Restaurer »** et confirmer la boîte de dialogue.
- **Résultat attendu** : L'interface Web, l'aperçu du CoreS3 et l'écran physique du CoreS3 reviennent simultanément aux derniers réglages enregistrés, et l'indicateur repasse au vert `Configuration enregistrée` avec les trois boutons désactivés.
- **Statut** : `NON TESTÉ`

### UX-05 — Enregistrement direct sans Essayer et persistance après redémarrage
- **Prérequis** : CoreS3 connecté.
- **Manipulation exacte** : Modifier un réglage (ex. nom de l'assistant ou volume) et cliquer directement sur **« Enregistrer »** sans avoir cliqué sur `Essayer`. Redémarrer physiquement le CoreS3 puis reconnecter l'interface Web.
- **Résultat attendu** : La modification est appliquée et enregistrée en une seule action ; après redémarrage, le CoreS3 démarre avec la configuration enregistrée.
- **Statut** : `NON TESTÉ`

---

## 1. Tests QUICK obligatoires (reprise à QUICK-06)

### QUICK-01 — Démarrage du CoreS3 et affichage autonome
- **Prérequis** : Firmware VoiceKit-Studio v0.1.0 flashé avec `firmware/include/secrets.h` configuré (Wi-Fi + au moins une clé API).
- **Manipulation exacte** : Alimenter le CoreS3 (USB ou batterie) et observer l'écran 320×240 jusqu'à stabilisation.
- **Résultat attendu** : Affichage paysage 320×240 net (rotation 0), nom de l'assistant, fournisseur actif, pastille Wi-Fi verte, état `PRET`, voix, volume, bouton central `PARLER` et bouton `STOP`.
- **Informations à relever** : Temps jusqu'à `PRET`, RSSI Wi-Fi, absence de scintillement ou d'artefact graphique.
- **Statut** : `PASS (v0.1.0.1)`

### QUICK-02 — Connexion Web Serial et lecture de la configuration réelle
- **Prérequis** : Serveur local lancé (`start.bat` ou `npm start`), aucun moniteur série PlatformIO ouvert, Chrome sur `http://127.0.0.1:3000`.
- **Manipulation exacte** : Cliquer sur « Connecter le CoreS3 », choisir le port USB CDC du CoreS3.
- **Résultat attendu** : Badge USB « Connecté », version firmware `v0.1.0`, version VoiceKit `v0.6.7.2`, résumé du Tableau de bord rempli avec les valeurs réelles du CoreS3, écran en direct synchronisé.
- **Informations à relever** : Port COM, versions affichées, état Wi-Fi et disponibilité des clés API (Oui/Non uniquement, aucune clé exposée).
- **Statut** : `PASS (v0.1.0.1)`

### QUICK-03 — Modification du volume et écoute d'une phrase de test
- **Prérequis** : QUICK-02 réussi, session IA prête.
- **Manipulation exacte** : Aller dans « Audio », déplacer le curseur de volume (ex. 50 % puis 75 %), cliquer sur « Test sonore » puis « Test de synthèse vocale ».
- **Résultat attendu** : Le volume affiché sur le CoreS3 suit sans saturation du port série ; le bip matériel et la phrase TTS sortent réellement sur le haut-parleur AW88298 au niveau demandé.
- **Informations à relever** : Différence audible de volume, absence de saturation/clipping, fluidité du port série.
- **Statut** : `PASS (v0.1.0.1)`

### QUICK-04 — Changement de voix et comparaison rapide
- **Prérequis** : QUICK-02 réussi, session IA prête.
- **Manipulation exacte** : Aller dans « Voix et langue », filtrer les voix, cliquer sur « Écouter » sur deux voix différentes (ex. `Kore` puis `Puck` ou `Aoede`) sans enregistrer.
- **Résultat attendu** : Le CoreS3 applique temporairement chaque voix en RAM et prononce la phrase sur son haut-parleur avec le timbre correspondant. Badge « Appliquée temporairement (RAM) ».
- **Informations à relever** : Temps de bascule de voix, confirmation visuelle `config_applied`, timbre audible distinct.
- **Statut** : `PASS (v0.1.0.1)`

### QUICK-05 — Modification de la personnalité et vérification en conversation
- **Prérequis** : QUICK-02 réussi.
- **Manipulation exacte** : Aller dans « Personnalité », modifier le nom (ex. « Archimède ») et les instructions système, cliquer sur « Enregistrer durablement », redémarrer le CoreS3 (pour injection dans `conversationInstruction` VoiceKit v0.6.7.2), puis poser une question orale.
- **Résultat attendu** : L'assistant adopte fidèlement la nouvelle identité et les consignes de longueur/ton dans sa réponse vocale.
- **Informations à relever** : Aperçu des instructions finales, comportement vocal observé.
- **Statut** : `PASS (v0.1.0.1)`

### QUICK-06 — Conversation Push-to-Talk depuis le navigateur puis depuis le CoreS3
- **Prérequis** : QUICK-02 réussi, état `PRET`.
- **Manipulation exacte** :
  1. Depuis Chrome (zone droite), cliquer sur « Parler », poser une question courte, cliquer sur « Terminer ».
  2. Depuis l'écran tactile du CoreS3, toucher `PARLER`, poser une question courte, toucher `TERMINER`.
- **Résultat attendu** : Les deux interfaces restent synchronisées (`ECOUTE` → `TRAITEMENT` → `REPONSE` → `PRET`), la réponse audio est restituée par le CoreS3 dans les deux cas.
- **Informations à relever** : Latence mesurée dans Diagnostics, synchronisation de l'aperçu CoreS3 en direct.
- **Statut** : `NON TESTÉ`

### QUICK-07 — Vérification de STOP prioritaire et du rejet local du silence
- **Prérequis** : QUICK-06 réussi.
- **Manipulation exacte** :
  1. Cliquer sur « Parler », rester silencieux 1 seconde, cliquer sur « Terminer ».
  2. Lancer une réponse vocale (« Tester la voix » ou question) et appuyer immédiatement sur `STOP` (puis tester aussi depuis l'écran tactile).
- **Résultat attendu** :
  1. Le silence est rejeté localement (`Silence rejeté`) sans envoi inutile au serveur IA, retour immédiat à `PRET`.
  2. `STOP` coupe instantanément le haut-parleur et ramène le CoreS3 à `PRET` sans blocage.
- **Informations à relever** : Raison de rejet (`SILENCE` / `LOW_ENERGY`), délai d'arrêt de `STOP`.
- **Statut** : `NON TESTÉ`

### QUICK-08 — Bascule Gemini ↔ OpenAI
- **Prérequis** : `GEMINI_API_KEY` et `OPENAI_API_KEY` toutes deux renseignées dans `secrets.h`.
- **Manipulation exacte** : Dans « Intelligence artificielle », sélectionner OpenAI Realtime, cliquer sur « Appliquer », tester la voix, puis rebasculer vers Google Gemini Live et tester la voix.
- **Résultat attendu** : Fermeture propre de la session précédente, mise à jour automatique de la liste des voix, reconnexion sous 15 s, aucune impasse dans l'état « Connexion en cours », synthèse fonctionnelle sur les deux fournisseurs.
- **Informations à relever** : Temps de bascule dans chaque sens, RAM interne et DMA libres avant/après.
- **Statut** : `NON TESTÉ`

### QUICK-09 — Enregistrement NVS, redémarrage et restauration complète
- **Prérequis** : QUICK-02 réussi.
- **Manipulation exacte** : Charger le profil « Conteur » (ou un profil personnalisé), ajuster le volume (ex. 70 %), cliquer sur « Enregistrer sur le CoreS3 », débrancher/rebrancher l'alimentation du CoreS3, puis reconnecter l'application Web.
- **Résultat attendu** : Au redémarrage, le CoreS3 restaure automatiquement le profil enregistré (nom, fournisseur, voix, langue, volume, instructions) et le badge affiche « Enregistrée sur le CoreS3 ».
- **Informations à relever** : Taille enregistrée en octets, exactitude de tous les champs relus après redémarrage.
- **Statut** : `NON TESTÉ`

### QUICK-10 — Fonctionnement autonome sur batterie après déconnexion USB
- **Prérequis** : QUICK-09 réussi, batterie CoreS3 chargée, Wi-Fi accessible.
- **Manipulation exacte** : Débrancher physiquement le câble USB-C pendant que le CoreS3 est prêt (ou en fin de session), puis lancer une conversation Push-to-Talk directement sur l'écran tactile du CoreS3.
- **Résultat attendu** : Le débranchement USB ne redémarre ni ne bloque le CoreS3 ; Chrome affiche « CoreS3 débranché » proprement ; le CoreS3 exécute la conversation vocale de manière 100 % autonome sur batterie et Wi-Fi.
- **Informations à relever** : Stabilité de la session pendant le débranchement, qualité audio autonome.
- **Statut** : `NON TESTÉ`

---

## 2. Tests complémentaires de stabilité

### STAB-01 — Changements répétés de voix (10 cycles)
- **Prérequis** : CoreS3 connecté, Diagnostics ouverts.
- **Manipulation exacte** : Alterner 10 fois entre 3 voix du même fournisseur avec un test vocal à chaque changement.
- **Résultat attendu** : 10/10 succès, aucune fuite mémoire significative (comparer `freeHeapBytes`, `minFreeHeapBytes`, `freeDmaBytes` et `freePsramBytes`).
- **Informations à relever** : Heap/DMA/PSRAM au cycle 1 vs cycle 10, `errorCount`.
- **Statut** : `NON TESTÉ`

### STAB-02 — Bascules répétées Gemini ↔ OpenAI (5 allers-retours)
- **Prérequis** : Deux clés API actives dans `secrets.h`.
- **Manipulation exacte** : Effectuer 5 allers-retours Gemini → OpenAI → Gemini avec 1 phrase de test par bascule.
- **Résultat attendu** : Aucune fragmentation critique, aucune tâche orpheline (`taskCount` stable), aucun blocage en reconnexion.
- **Informations à relever** : `taskCount`, `largestFreeBlockBytes`, `reconnectCount`, `errorCount`.
- **Statut** : `NON TESTÉ`


---

## Suite v0.4.0 (`tests/v040-easy-install-config.test.mjs`)

- **Tests automatisés** : 11 nouveaux tests couvrant la matrice de synchronisation (8 cas), la comparaison indépendante de l'ordre des clés, l'annulation de modification, la fusion 3-voies, le changement de CoreS3, la suspension après Annuler, le filtrage des secrets, le firmware générique sans secrets, le serveur `/api/firmware/catalog`, les 5 cas de la fenêtre Firmware et l'assistant 5 étapes (**43 / 43 PASS**).
- **Tests matériels QUICK** : voir [docs/QUICK_TEST_V040.md](QUICK_TEST_V040.md) (`QUICK-01` à `QUICK-17`).

---

## Suite v0.5.2 — Connexion intelligente

### Tests unitaires Node.js (`npm test` — 70 tests)
- `tests/v052-auto-connect.test.mjs` :
  - Persistance non sensible (`knownDevicesStore`) et filtrage des candidats USB.
  - Démarrage sans port autorisé (aucun appel automatique à `requestPort()`).
  - Reconnexion automatique au démarrage avec un CoreS3 autorisé.
  - Branchement à chaud, débranchement et rebranchement automatique.
  - Déconnexion volontaire (aucune reconnexion immédiate ; réactivation par clic ou débranchement physique).
  - Plusieurs appareils : CAS B (1 compatible + 1 incompatible), CAS C (2 CoreS3 ambigus), CAS D (2e branché en session).
  - Port occupé et suspension stricte pendant le flashage (`SerialPortCoordinator`).
  - Stabilité sur 50 cycles connexion / déconnexion (zéro fuite d'écouteurs, zéro double connexion).

### Tests navigateur Playwright/Chromium (`npm run test:e2e` — 25 tests)
- `tests/e2e/mockSerialHarness.js` : harnais Web Serial isolé (tests uniquement) supportant `getPorts()`, `requestPort()`, `getInfo()`, événements `connect`/`disconnect`, multi-ports, ports occupés, annulations et réponses tardives.
- `tests/e2e/studio-v052.spec.mjs` (`TEST-A` à `TEST-L`) :
  - `TEST-A` : Première connexion (zéro `requestPort()` auto, aide discrète, annulation douce).
  - `TEST-B` : Reconnexion automatique sans `requestPort()` et affichage direct de **Mon assistant**.
  - `TEST-C` : Branchement à chaud.
  - `TEST-D` : Débranchement et rebranchement automatique.
  - `TEST-E` : Déconnexion volontaire sans reconnexion immédiate.
  - `TEST-F` : Plusieurs appareils (sélecteur intégré **Choisissez votre CoreS3**).
  - `TEST-G` : Port occupé (message clair, **Réessayer**, **Choisir un autre appareil**, aucune réinstallation firmware).
  - `TEST-H` : Appareil incompatible (seul `hello` envoyé, aucune commande de configuration).
  - `TEST-I` : Coordination avec la fenêtre d'installation / récupération.
  - `TEST-J` : Stabilité sur 50 cycles connexion / déconnexion + conversation vocale intacte.
  - `TEST-K` : Navigation existante **Mon assistant** ↔ **Mon CoreS3**.
  - `TEST-L` : Changement d'appareil (aucune configuration du premier CoreS3 appliquée au second).

### Test matériel utilisateur
- Voir [docs/QUICK_TEST_V052.md](QUICK_TEST_V052.md) (`QUICK-01 — Connexion transparente`, statut `NON TESTÉ` tant que non exécuté sur CoreS3 physique).
