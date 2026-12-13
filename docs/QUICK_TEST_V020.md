# Plan de test QUICK matériel — VoiceKit-Studio v0.2.0

> **Règle de sincérité** : Tous les tests matériels ci-dessous nécessitent un **M5Stack CoreS3 physique** et restent au statut **`NON TESTÉ`** tant qu'ils n'ont pas été exécutés sur l'appareil.
> **Firmware requis** : `VoiceKit-Studio v0.1.0.2` (aucun reflashage nécessaire si déjà installé sur le CoreS3).

---

### QUICK-01 — Ouverture de VoiceKit Studio v0.2.0 et vérification des 7 onglets
- **Objectif** : Vérifier l'affichage par défaut en Mode Simple, l'identité visuelle fidèle à la maquette et la présence des 7 onglets sans erreur console.
- **Manipulations courtes** :
  1. Lancer `start.bat` (ou `npm start`) puis ouvrir `http://127.0.0.1:3000` dans Chrome/Edge.
  2. Parcourir les 7 onglets (`Conversation`, `Personnalité`, `Écoute`, `Audio`, `Actions`, `Connexion`, `Avancé`).
  3. Ouvrir la console développeur (`F12`) et vérifier l'absence d'erreur JavaScript.
- **Résultat attendu** : Interface turquoise sombre avec mots interactifs `#E1FF67`, badge `v0.2.0`, sélecteur `[ Simple ] [ Expert ]`, statut `CoreS3 déconnecté`, 7 onglets fonctionnels, commandes matérielles désactivées hors ligne, zéro erreur console.
- **Statut** : `NON TESTÉ`

---

### QUICK-02 — Connexion du CoreS3 et lecture de l'état réel
- **Objectif** : Vérifier la connexion Web Serial réelle, la remontée USB/Wi-Fi et la synchronisation de la configuration active du CoreS3.
- **Manipulations courtes** :
  1. Brancher le CoreS3 en USB-C (aucun moniteur série ouvert).
  2. Cliquer sur **« Connecter le CoreS3 »** et sélectionner le port COM.
  3. Ouvrir l'onglet **Connexion**.
- **Résultat attendu** : L'en-tête affiche `CoreS3 connecté` et l'état Wi-Fi réel (`Wi-Fi connecté (-XX dBm)`). L'onglet Connexion affiche la carte (`M5Stack-CoreS3`), la version firmware (`v0.1.0.2`), VoiceKit (`v0.6.7.2`), l'état Wi-Fi, la disponibilité Gemini/OpenAI (sans clé exposée) et la configuration réelle est chargée dans les phrases.
- **Statut** : `NON TESTÉ`

---

### QUICK-03 — Modification de la voix dans une phrase et écoute sur le CoreS3
- **Objectif** : Vérifier le sélecteur de voix contextuel et l'écoute réelle par le bouton haut-parleur 🔊 via `voicePreview.js`.
- **Manipulations courtes** :
  1. Dans **Conversation**, cliquer sur le nom de la voix (ex. `Kore`), filtrer éventuellement par genre, et choisir une autre voix (ex. `Puck` ou `Aoede`).
  2. Cliquer sur le bouton haut-parleur 🔊 à côté de la voix (sans cliquer sur `Essayer`).
- **Résultat attendu** : Le panneau affiche `Préparation…` (et `Connexion…` si nécessaire) puis `Lecture`, le haut-parleur du CoreS3 prononce réellement la phrase d'essai avec la nouvelle voix, `STOP` reste accessible pendant la lecture, puis l'état revient à `Prêt`.
- **Statut** : `NON TESTÉ`

---

### QUICK-04 — Modification du volume et utilisation d'Essayer
- **Objectif** : Vérifier le curseur contextuel de volume et la commande `Essayer` (`apply_config` en RAM sans écriture NVS).
- **Manipulations courtes** :
  1. Aller dans **Audio**, cliquer sur le pourcentage de volume et régler une nouvelle valeur (ex. `75 %`), puis valider.
  2. Cliquer sur **Essayer** puis sur **Test du haut-parleur (bip matériel)**.
- **Résultat attendu** : Le bip matériel retentit au nouveau volume sur le CoreS3, le badge indique `Essai en cours` et aucune écriture permanente NVS n'est effectuée.
- **Statut** : `NON TESTÉ`

---

### QUICK-05 — Bascule Simple ↔ Expert et conservation des réglages
- **Objectif** : Vérifier la synchronisation instantanée entre les deux modes sans reconnexion USB ni perte de modification.
- **Manipulations courtes** :
  1. En Mode Simple, modifier un paramètre en attente (ex. ton ou nom d'assistant) sans enregistrer.
  2. Cliquer sur **Expert** dans l'en-tête, vérifier la valeur dans la rubrique correspondante, puis recliquer sur **Simple**.
- **Résultat attendu** : Passage instantané, la connexion USB reste active sans interruption, et la modification en attente est strictement conservée dans les deux modes.
- **Statut** : `NON TESTÉ`

---

### QUICK-06 — Modification de la personnalité et avertissement de redémarrage
- **Objectif** : Vérifier l'édition de la consigne principale, le compteur de caractères, l'aperçu du prompt effectif et l'avertissement `promptRequiresReboot`.
- **Manipulations courtes** :
  1. Aller dans **Personnalité**, cliquer sur la consigne principale entre guillemets, modifier le texte dans la fenêtre multiligne et valider.
  2. Ouvrir « Consulter les instructions système effectives ».
  3. Cliquer sur **Essayer**.
- **Résultat attendu** : Le compteur `N / 1500 caractères` s'actualise en direct, le prompt effectif reflète la modification, et l'avertissement « Enregistre les réglages puis redémarre le CoreS3 pour activer cette personnalité » s'affiche clairement.
- **Statut** : `NON TESTÉ`

---

### QUICK-07 — Conversation complète (PARLER, TERMINER, réponse et STOP)
- **Objectif** : Vérifier la synchronisation complète du panneau CoreS3 en direct avec l'appareil physique pendant une conversation réelle.
- **Manipulations courtes** :
  1. Cliquer sur **PARLER**, poser une question courte, puis cliquer sur **TERMINER**.
  2. Pendant la réponse vocale du CoreS3, observer l'onde animée puis cliquer sur **STOP**.
- **Résultat attendu** : Le bouton principal suit exactement `PARLER` → `TERMINER` → `ANNULER` → `STOP`, l'écran du CoreS3 physique reste synchronisé, l'onde ne s'anime que pendant l'écoute/lecture réelle, et `STOP` coupe immédiatement le son.
- **Statut** : `NON TESTÉ`

---

### QUICK-08 — Bascule Gemini ↔ OpenAI
- **Objectif** : Vérifier le changement de fournisseur dans la phrase Conversation et l'adaptation automatique de la voix.
- **Prérequis** : Clés Gemini et OpenAI toutes deux configurées dans `firmware/include/secrets.h`.
- **Manipulations courtes** :
  1. Dans **Conversation**, cliquer sur `Gemini` et choisir `OpenAI`.
  2. Cliquer sur **Essayer** puis écouter la voix via 🔊.
  3. Rebasculer vers `Gemini`, cliquer sur **Essayer** et écouter la voix.
- **Résultat attendu** : La voix s'adapte automatiquement à une voix compatible du fournisseur choisi avec un message discret, les autres paramètres (langue, ton, consigne) sont préservés, et la synthèse vocale fonctionne sur les deux fournisseurs.
- **Statut** : `NON TESTÉ`

---

### QUICK-09 — Enregistrement durable, redémarrage CoreS3 et persistance
- **Objectif** : Vérifier la persistance NVS (`save_config`) après redémarrage physique du CoreS3.
- **Manipulations courtes** :
  1. Modifier la voix et le volume, puis cliquer sur **Enregistrer**.
  2. Redémarrer physiquement le CoreS3 (débrancher/rebrancher l'USB-C ou reset).
  3. Reconnecter le CoreS3 dans VoiceKit Studio.
- **Résultat attendu** : Au redémarrage, le CoreS3 restaure la voix et le volume enregistrés, et le badge affiche `Configuration enregistrée`.
- **Statut** : `NON TESTÉ`

---

### QUICK-10 — Déconnexion puis reconnexion USB
- **Objectif** : Vérifier la reprise propre après déconnexion/reconnexion sans blocage ni écrasement silencieux.
- **Manipulations courtes** :
  1. Cliquer sur **Déconnecter** (ou débrancher le câble USB-C).
  2. Vérifier le passage à `CoreS3 déconnecté` et la désactivation des boutons matériels.
  3. Rebrancher et cliquer sur **Connecter le CoreS3**.
- **Résultat attendu** : La déconnexion est détectée proprement sans erreur bloquante, la reconnexion récupère l'état réel (USB, Wi-Fi, configuration active) et le bouton **PARLER** redevient immédiatement utilisable.
- **Statut** : `NON TESTÉ`
