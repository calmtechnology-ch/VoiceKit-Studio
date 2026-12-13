# Plan de test matériel QUICK — VoiceKit Studio v0.4.0

Ce plan regroupe les 17 vérifications matérielles réelles à exécuter sur un **M5Stack CoreS3** physique.  
Aucun test matériel n'a été exécuté automatiquement : tous les statuts initiaux sont donc **`NON TESTÉ`**.

---

## Groupe A — Interface et synchronisation

### QUICK-01 — Connexion sans modification locale
- **Objectif** : Vérifier le chargement automatique silencieux depuis un CoreS3 déjà configuré.
- **Manipulations** : Ouvrir VoiceKit Studio, ne rien modifier, cliquer sur **Connecter** et sélectionner le CoreS3.
- **Résultat attendu** : Les réglages du CoreS3 se chargent automatiquement. Aucune fenêtre de comparaison n'apparaît.
- **Statut** : `NON TESTÉ`

### QUICK-02 — Déconnexion et reconnexion identique
- **Objectif** : Vérifier l'absence de confirmation inutile lors d'une reconnexion.
- **Manipulations** : Cliquer sur **Déconnecter** (ou débrancher l'USB) puis reconnecter le même CoreS3 sans rien modifier.
- **Résultat attendu** : Relecture silencieuse, aucune fenêtre de confirmation.
- **Statut** : `NON TESTÉ`

### QUICK-03 — Préparation hors connexion et comparaison visuelle
- **Objectif** : Vérifier le tableau des différences en français.
- **Manipulations** : CoreS3 déconnecté, modifier le volume et la personnalité, puis cliquer sur **Connecter**.
- **Résultat attendu** : La fenêtre « Quelle configuration veux-tu utiliser ? » présente uniquement les paramètres modifiés avec des intitulés en français, sans secret ni nom JSON.
- **Statut** : `NON TESTÉ`

### QUICK-04 — Choix de résolution de conflit
- **Objectif** : Vérifier les trois issues sans perte silencieuse ni écriture NVS automatique.
- **Manipulations** : Reproduire QUICK-03 et tester successivement **Garder les réglages du CoreS3**, **Utiliser les réglages du PC**, puis **Annuler**.
- **Résultat attendu** : Chaque bouton applique exactement l'action décrite ; aucune sauvegarde NVS n'est déclenchée sans clic sur **Enregistrer**.
- **Statut** : `NON TESTÉ`

---

## Groupe B — Installation

### QUICK-05 — Nouvelle fenêtre Firmware
- **Objectif** : Vérifier la clarté de la vue principale sans jargon technique.
- **Manipulations** : Cliquer sur **⚡ Firmware** (CoreS3 connecté puis déconnecté).
- **Résultat attendu** : Affichage clair de la version installée et de la version disponible (`v0.4.0`), options techniques masquées sous **Options avancées**.
- **Statut** : `NON TESTÉ`

### QUICK-06 — Détection automatique du paquet générique
- **Objectif** : Vérifier qu'aucune sélection de dossier/fichier n'est demandée.
- **Manipulations** : Ouvrir **⚡ Firmware** et vérifier que **Installer VoiceKit** ou **Mettre à jour le CoreS3** est directement actif.
- **Résultat attendu** : Le paquet générique `v0.4.0` est détecté automatiquement.
- **Statut** : `NON TESTÉ`

### QUICK-07 — Installation guidée du firmware générique
- **Objectif** : Vérifier le flashage complet, la barre de progression réelle et la reconnexion.
- **Manipulations** : Lancer **Installer VoiceKit** / **Mettre à jour le CoreS3**, sélectionner le port USB, cocher la confirmation CoreS3 et valider.
- **Résultat attendu** : Progression réelle 0 → 100 %, vérification MD5, redémarrage du CoreS3 et reconnexion en `v0.4.0`.
- **Statut** : `NON TESTÉ`

---

## Groupe C — Première configuration

### QUICK-08 — Démarrage sans identifiants
- **Objectif** : Vérifier l'écran d'accueil 320×240 et l'ouverture automatique de l'assistant 5 étapes.
- **Manipulations** : Démarrer le CoreS3 avec le firmware générique neuf et le connecter en USB.
- **Résultat attendu** : Le CoreS3 affiche `Bienvenue !` + `[ Configuration USB ]` ; VoiceKit Studio ouvre automatiquement l'assistant de première configuration.
- **Statut** : `NON TESTÉ`

### QUICK-09 — Scan et configuration Wi-Fi
- **Objectif** : Vérifier le scan 2,4 GHz par le CoreS3 et la validation Wi-Fi.
- **Manipulations** : À l'étape 2, toucher `[ Configuration USB ]` sur le CoreS3, sélectionner le réseau Wi-Fi, saisir le mot de passe et cliquer sur **Tester la connexion**.
- **Résultat attendu** : `✓ Ton CoreS3 est connecté au Wi-Fi.` et passage à l'étape 3.
- **Statut** : `NON TESTÉ`

### QUICK-10 — Configuration et test réel Gemini
- **Objectif** : Vérifier la validation HTTPS réelle de la clé Gemini par le CoreS3.
- **Manipulations** : À l'étape 3, choisir Gemini, saisir la clé API et cliquer sur **Tester ma clé**.
- **Résultat attendu** : Validation réelle réussie, champ effacé, passage à l'étape 4.
- **Statut** : `NON TESTÉ`

### QUICK-11 — Personnalité, voix et première conversation
- **Objectif** : Vérifier la prévisualisation vocale et la première conversation.
- **Manipulations** : Choisir un profil et une voix, cliquer sur **Écouter la voix**, continuer, cliquer sur **PARLER** puis **Terminer la configuration**.
- **Résultat attendu** : Voix entendue, conversation fonctionnelle, sauvegarde confirmée, affichage de « Tu peux maintenant utiliser ton CoreS3 sans ordinateur. ».
- **Statut** : `NON TESTÉ`

### QUICK-12 — Fonctionnement autonome sans PC
- **Objectif** : Vérifier le démarrage autonome sur batterie ou alimentation USB secteur.
- **Manipulations** : Débrancher le CoreS3 du PC, le redémarrer et lancer une conversation tactile.
- **Résultat attendu** : Connexion Wi-Fi automatique, session IA prête, conversation complète sans ordinateur.
- **Statut** : `NON TESTÉ`

---

## Groupe D — Fiabilité

### QUICK-13 — Ajout OpenAI et bascule bidirectionnelle
- **Objectif** : Vérifier l'ajout d'un second fournisseur sans perdre le premier.
- **Manipulations** : Dans **Connexion → Services IA**, ajouter une clé OpenAI, puis basculer Gemini → OpenAI → Gemini dans **Conversation**.
- **Résultat attendu** : Les deux clés coexistent, la voix s'adapte automatiquement, les deux fournisseurs répondent.
- **Statut** : `NON TESTÉ`

### QUICK-14 — Récupération après saisie incorrecte
- **Objectif** : Vérifier la préservation des identifiants précédents en cas d'erreur.
- **Manipulations** : Tenter un changement Wi-Fi avec un mauvais mot de passe, puis un test avec une clé API invalide.
- **Résultat attendu** : Messages d'erreur explicites en français ; le Wi-Fi et la clé valides précédents restent intacts et fonctionnels.
- **Statut** : `NON TESTÉ`

### QUICK-15 — Absence totale de secrets exposés
- **Objectif** : Contrôler qu'aucun secret n'apparaît dans les journaux, diagnostics ou exports.
- **Manipulations** : Consulter **Avancé → Journaux**, exporter un diagnostic JSON et exporter un profil JSON.
- **Résultat attendu** : Zéro mot de passe Wi-Fi et zéro clé API dans tous les fichiers et affichages.
- **Statut** : `NON TESTÉ`

### QUICK-16 — Conservation après mise à jour compatible
- **Objectif** : Vérifier que la NVS (`vkstudio` et `vkcreds`) survit à une réinstallation/mise à jour.
- **Manipulations** : Ouvrir **⚡ Firmware → Réinstaller le firmware** en mode mise à jour.
- **Résultat attendu** : Après redémarrage, Wi-Fi, clés API et réglages de l'assistant sont toujours présents.
- **Statut** : `NON TESTÉ`

### QUICK-17 — Réinitialisation volontaire
- **Objectif** : Vérifier le retour propre à l'écran d'accueil initial.
- **Manipulations** : Sur un appareil de test, ouvrir **Avancé → Réinitialiser mon CoreS3**, confirmer la suppression des identifiants et toucher **AUTORISER** sur le CoreS3.
- **Résultat attendu** : Identifiants effacés, retour immédiat à l'écran `Bienvenue !` sur le CoreS3.
- **Statut** : `NON TESTÉ`
