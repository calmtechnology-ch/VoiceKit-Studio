# Tests QUICK UX — VoiceKit-Studio v0.2.0.1

Campagne de vérification rapide ciblée sur les corrections ergonomiques et graphiques du **Mode Simple v0.2.0.1**.

> **Prérequis** : Lancer le serveur local (`start.bat` ou `npm start`) puis ouvrir `http://127.0.0.1:3000` dans Google Chrome ou Microsoft Edge.  
> **Aucun reflashage** du CoreS3 n'est requis (le firmware `v0.1.0.2` / `VoiceKit v0.6.7.2` est inchangé).

---

## UX-01 — Vérification graphique

- **Objectif** : Contrôler les contrastes CSS, la fidélité à la maquette et la compacité de l'en-tête.
- **Étapes** :
  1. Ouvrir `http://127.0.0.1:3000` en mode Simple.
  2. Vérifier que les mots interactifs dans la phrase (ex. `Gemini`, `français (Suisse)`, `Kore`, `amical`) s'affichent bien en **jaune-vert (`#E1FF67`)** avec soulignement discret et petite flèche, et surbrillance au survol.
  3. Vérifier que le bouton **Enregistrer** affiche un texte sombre (`#163B36`) parfaitement lisible sur fond jaune-vert (`#E1FF67`).
  4. Connecter le CoreS3 (ou vérifier le bouton secondaire) et vérifier que le bouton **Déconnecter** adopte un style secondaire arrondi translucide avec texte blanc lisible.
  5. Vérifier que l'en-tête tient sur une seule ligne compacte (~65 à 85 px sur ordinateur) et ne contient **aucun sélecteur de profil**.
  6. Contrôler l'absence de débordement horizontal sur les résolutions `1920×1080`, `1600×900`, `1366×768` et `1280×720`.
- **Statut** : `NON TESTÉ`

---

## UX-02 — Personnalité (sélecteur de profil intégré)

- **Objectif** : Valider la sélection de profil directement depuis la phrase interactive de l'onglet Personnalité.
- **Étapes** :
  1. Ouvrir l'onglet **Personnalité**.
  2. Vérifier que le premier paramètre interactif est le profil dans la phrase (ex. *« Je veux que mon assistant soit [mon assistant personnel Oscar ▾]. »*).
  3. Cliquer sur ce profil pour ouvrir le menu contextuel : vérifier la coche `✓` sur le profil actif et la présence des 6 profils avec une courte description chacun.
  4. Sélectionner **Un conteur**.
  5. Vérifier que la phrase se met à jour (*« … soit [un conteur ▾]. »*) et que les instructions affichées correspondent au profil Conteur (`Merlin`).
  6. Vérifier qu'aucune sauvegarde automatique ni commande USB involontaire n'a été envoyée.
- **Statut** : `NON TESTÉ`

---

## UX-03 — Changement de profil avec protection des modifications

- **Objectif** : Vérifier la demande de confirmation uniquement lorsqu'une modification manuelle risque d'être perdue, ainsi que l'annulation propre.
- **Étapes** :
  1. Dans **Personnalité**, cliquer sur les instructions, modifier le texte et valider.
  2. Vérifier l'apparition de l'indicateur discret **`Profil Conteur modifié`**.
  3. Cliquer sur le profil dans la phrase et sélectionner un autre profil (ex. **Un traducteur**).
  4. Vérifier l'ouverture de la boîte de confirmation (*« Charger le profil Traducteur remplacera certains de tes réglages actuels. »* avec `[ Charger le profil ]` et `[ Annuler ]`).
  5. Cliquer sur **Annuler**.
  6. Vérifier que la modification manuelle des instructions est intégralement conservée.
- **Statut** : `NON TESTÉ`

---

## UX-04 — Écoute simplifiée et réglages détaillés

- **Objectif** : Vérifier la simplification du vocabulaire dans la vue principale et l'accès aux valeurs réelles.
- **Étapes** :
  1. Ouvrir l'onglet **Écoute**.
  2. Vérifier que les phrases sont simples (*« Je touche l'écran pour commencer à parler et je le touche à nouveau pour terminer. Je peux parler pendant [15 secondes ▾] maximum. Le filtrage du silence est [normal ▾]. »*).
  3. Vérifier l'absence de tout terme `RMS` ou milliseconde dans la vue principale, et l'absence de flèche sur le déclenchement unique.
  4. Cliquer sur le bouton **`ⓘ`** pour vérifier l'aide contextuelle courte et la section « En savoir plus ».
  5. Déplier **Réglages détaillés** et vérifier l'affichage des valeurs réelles (`380`, `250`, `350`, `120`, `1200`, `15000`).
  6. Modifier le seuil silence (ex. `520`) et vérifier que la phrase affiche `[personnalisé ▾]` sans écraser la valeur.
- **Statut** : `NON TESTÉ`

---

## UX-05 — Synchronisation Mode Simple / Mode Expert

- **Objectif** : Confirmer le partage strict de l'état `draftConfig` entre les deux modes.
- **Étapes** :
  1. Modifier une valeur dans le mode **Simple** (ex. volume à `75 %` dans Audio ou ton `calme` dans Conversation).
  2. Cliquer sur **Expert** dans l'en-tête.
  3. Vérifier que la valeur modifiée est immédiatement présente dans le mode Expert.
  4. Revenir sur **Simple** et vérifier qu'aucune modification n'a été perdue.
- **Statut** : `NON TESTÉ`

---

## UX-06 — Test matériel réel sur M5Stack CoreS3

- **Objectif** : Vérifier les opérations vocales réelles et la non-régression matérielle.
- **Étapes** :
  1. Connecter le **CoreS3** en USB (vérifier les pastilles `● CoreS3` et `● Wi-Fi` avec le RSSI en infobulle, ainsi que le bouton `Déconnecter`).
  2. Dans **Conversation** ou **Audio**, choisir une voix (ex. `Puck` ou `Aoede`) et cliquer sur le bouton haut-parleur **`🔊`** pour écouter réellement cette voix sur le CoreS3.
  3. Modifier un réglage, cliquer sur **Essayer** (vérifier l'infobulle et l'application temporaire sans écriture NVS).
  4. Lancer une prise de parole avec **PARLER**, parler, cliquer sur **TERMINER**, puis interrompre la réponse avec **STOP**.
  5. Vérifier le retour immédiat à l'état `Prêt` et l'absence d'erreur dans la console navigateur.
- **Statut** : `NON TESTÉ`
