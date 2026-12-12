# Plan de validation matérielle QUICK — VoiceKit-Studio v0.1.0

> **Règle de sincérité** : Tous les tests matériels ci-dessous sont initialement marqués **`NON TESTÉ`** tant qu'ils n'ont pas été exécutés sur un véritable M5Stack CoreS3 physique.

## 1. Tests QUICK obligatoires (v0.1.0)

### QUICK-01 — Démarrage du CoreS3 et affichage autonome
- **Prérequis** : Firmware VoiceKit-Studio v0.1.0 flashé avec `firmware/include/secrets.h` configuré (Wi-Fi + au moins une clé API).
- **Manipulation exacte** : Alimenter le CoreS3 (USB ou batterie) et observer l'écran 320×240 jusqu'à stabilisation.
- **Résultat attendu** : Affichage paysage 320×240 net (rotation 0), nom de l'assistant, fournisseur actif, pastille Wi-Fi verte, état `PRET`, voix, volume, bouton central `PARLER` et bouton `STOP`.
- **Informations à relever** : Temps jusqu'à `PRET`, RSSI Wi-Fi, absence de scintillement ou d'artefact graphique.
- **Statut** : `NON TESTÉ`

### QUICK-02 — Connexion Web Serial et lecture de la configuration réelle
- **Prérequis** : Serveur local lancé (`start.bat` ou `npm start`), aucun moniteur série PlatformIO ouvert, Chrome sur `http://127.0.0.1:3000`.
- **Manipulation exacte** : Cliquer sur « Connecter le CoreS3 », choisir le port USB CDC du CoreS3.
- **Résultat attendu** : Badge USB « Connecté », version firmware `v0.1.0`, version VoiceKit `v0.6.7.2`, résumé du Tableau de bord rempli avec les valeurs réelles du CoreS3, écran en direct synchronisé.
- **Informations à relever** : Port COM, versions affichées, état Wi-Fi et disponibilité des clés API (Oui/Non uniquement, aucune clé exposée).
- **Statut** : `NON TESTÉ`

### QUICK-03 — Modification du volume et écoute d'une phrase de test
- **Prérequis** : QUICK-02 réussi, session IA prête.
- **Manipulation exacte** : Aller dans « Audio », déplacer le curseur de volume (ex. 50 % puis 75 %), cliquer sur « Test sonore » puis « Test de synthèse vocale ».
- **Résultat attendu** : Le volume affiché sur le CoreS3 suit sans saturation du port série ; le bip matériel et la phrase TTS sortent réellement sur le haut-parleur AW88298 au niveau demandé.
- **Informations à relever** : Différence audible de volume, absence de saturation/clipping, fluidité du port série.
- **Statut** : `NON TESTÉ`

### QUICK-04 — Changement de voix et comparaison rapide
- **Prérequis** : QUICK-02 réussi, session IA prête.
- **Manipulation exacte** : Aller dans « Voix et langue », filtrer les voix, cliquer sur « Écouter » sur deux voix différentes (ex. `Kore` puis `Puck` ou `Aoede`) sans enregistrer.
- **Résultat attendu** : Le CoreS3 applique temporairement chaque voix en RAM et prononce la phrase sur son haut-parleur avec le timbre correspondant. Badge « Appliquée temporairement (RAM) ».
- **Informations à relever** : Temps de bascule de voix, confirmation visuelle `config_applied`, timbre audible distinct.
- **Statut** : `NON TESTÉ`

### QUICK-05 — Modification de la personnalité et vérification en conversation
- **Prérequis** : QUICK-02 réussi.
- **Manipulation exacte** : Aller dans « Personnalité », modifier le nom (ex. « Archimède ») et les instructions système, cliquer sur « Enregistrer durablement », redémarrer le CoreS3 (pour injection dans `conversationInstruction` VoiceKit v0.6.7.2), puis poser une question orale.
- **Résultat attendu** : L'assistant adopte fidèlement la nouvelle identité et les consignes de longueur/ton dans sa réponse vocale.
- **Informations à relever** : Aperçu des instructions finales, comportement vocal observé.
- **Statut** : `NON TESTÉ`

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
