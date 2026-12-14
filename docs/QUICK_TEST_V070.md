# Tests matériels rapides — VoiceKit Studio v0.7.0 / Firmware CoreS3 v0.5.0

> **Règle stricte** : Aucun test matériel n'est marqué `PASS` sans observation réelle sur un M5Stack CoreS3 physique.

| ID | Objectif | Statut |
| :--- | :--- | :--- |
| **QUICK-01** | Non-régression Assistant personnel après mise à jour firmware v0.5.0 | `NON TESTÉ` |
| **QUICK-02** | Ouverture de la bibliothèque Applications et sélection du Quiz | `NON TESTÉ` |
| **QUICK-03** | Configuration et exécution d'un Quiz complet avec calcul du score | `NON TESTÉ` |
| **QUICK-04** | Activation persistante, débranchement PC et fonctionnement autonome | `NON TESTÉ` |
| **QUICK-05** | Retour à l'Assistant personnel et vérification conversation vocale | `NON TESTÉ` |
| **QUICK-06** | Vérification FR/EN, mode hors connexion du Quiz et conservation des réglages | `NON TESTÉ` |

---

## QUICK-01 — Non-régression Assistant personnel (v0.6.1 → v0.7.0 / FW v0.5.0)

- **Actions à effectuer** :
  1. Connecter le CoreS3 en USB-C et ouvrir VoiceKit Studio `v0.7.0`.
  2. Mettre à jour le firmware vers la `v0.5.0` depuis **Installation & récupération** (ou **Mon CoreS3 → Maintenance**).
  3. Attendre le redémarrage et la reconnexion automatique.
  4. Vérifier que Wi-Fi, clés API, nom, voix et volume sont conservés.
  5. Appuyer sur **PARLER** (sur Studio ou sur l'écran du CoreS3), poser une question, puis appuyer sur **TERMINER** (et tester **STOP** pendant la réponse).
- **Résultat attendu** :
  - L'assistant personnel démarre automatiquement par défaut.
  - Les réglages existants sont préservés sans reconfiguration.
  - La conversation vocale et le bouton `STOP` fonctionnent comme en `v0.6.1`.
- **Statut** : `NON TESTÉ`

---

## QUICK-02 — Bibliothèque Applications et sélection du Quiz

- **Actions à effectuer** :
  1. Cliquer sur l'onglet **Applications** dans l'en-tête (`Applications | Mon assistant | Mon CoreS3`).
  2. Vérifier la présence exclusive des deux cartes (**Assistant personnel** et **Quiz interactif**).
  3. Vérifier que **Assistant personnel** porte le badge actif.
  4. Cliquer sur **Configurer** sur la carte **Quiz interactif**.
- **Résultat attendu** :
  - L'écran de configuration interactive du Quiz s'affiche avec les phrases interactives jaune-vert sans crochets.
  - Les 3 thèmes (`culture générale`, `géographie`, `sciences`) sont disponibles.
- **Statut** : `NON TESTÉ`

---

## QUICK-03 — Configuration et exécution d'un Quiz complet

- **Actions à effectuer** :
  1. Choisir le thème **géographie**, **5** questions, langue **français**, lecture vocale **activée**, correction **après chaque question**, ordre **aléatoire**.
  2. Cliquer sur **Essayer le quiz** (mode prévisualisation temporaire).
  3. Sur l'écran 320×240 du CoreS3, toucher **COMMENCER**.
  4. Répondre aux 5 questions via les boutons tactiles **A**, **B**, **C** (vérifier la lecture vocale et le bouton **STOP**).
  5. Consulter l'écran de fin de partie et les corrections.
- **Résultat attendu** :
  - Aucun texte tronqué ni chevauchement sur les 4 écrans du CoreS3.
  - Le score final et le pourcentage sont exacts et déterministes.
  - La progression et le score s'actualisent en direct dans Studio.
- **Statut** : `NON TESTÉ`

---

## QUICK-04 — Activation persistante et fonctionnement autonome (sans PC)

- **Actions à effectuer** :
  1. Dans la configuration du Quiz, cliquer sur **Activer sur mon CoreS3**.
  2. Attendre la confirmation d'enregistrement.
  3. Débrancher le câble USB-C du PC et redémarrer le CoreS3 (alimentation batterie ou chargeur USB).
  4. Lancer une partie de quiz directement sur le CoreS3.
- **Résultat attendu** :
  - Après redémarrage sans PC, le CoreS3 démarre directement sur l'écran d'accueil du Quiz.
  - Le quiz est entièrement jouable de façon autonome.
- **Statut** : `NON TESTÉ`

---

## QUICK-05 — Retour à l'Assistant personnel et conversation vocale

- **Actions à effectuer** :
  1. Revenir à l'Assistant personnel soit depuis le bouton **ASSISTANT / RETOUR** sur l'écran du CoreS3, soit depuis **Applications → Assistant personnel → Activer sur mon CoreS3**.
  2. Lancer une conversation vocale complète (**PARLER** → **TERMINER**).
- **Résultat attendu** :
  - L'écran du CoreS3 revient immédiatement sur l'interface de l'Assistant personnel.
  - La conversation vocale Gemini/OpenAI fonctionne normalement.
- **Statut** : `NON TESTÉ`

---

## QUICK-06 — Langues FR/EN, fonctionnement hors connexion et conservation des réglages

- **Actions à effectuer** :
  1. Basculer Studio en **EN** (`Applications | My assistant | My CoreS3`), configurer un quiz en **English** et l'activer sur le CoreS3.
  2. Couper le Wi-Fi (ou tester hors portée Wi-Fi) et jouer une partie complète en anglais au tactile.
  3. Revenir en **FR**, reconnecter le CoreS3 et vérifier que les réglages VoiceKit (Wi-Fi, clés API, voix, volume) sont intacts.
- **Résultat attendu** :
  - Les 4 écrans du Quiz s'affichent intégralement en anglais (et en français en mode FR).
  - Hors connexion, le quiz tactile fonctionne sans blocage ni erreur critique.
  - Tous les réglages VoiceKit et identifiants sont préservés.
- **Statut** : `NON TESTÉ`
