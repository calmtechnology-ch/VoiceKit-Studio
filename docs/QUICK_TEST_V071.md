# Quick Hardware Test Plan — VoiceKit Studio v0.7.1.5

> **Target Hardware:** M5Stack CoreS3 (USB-C data cable + 2.4 GHz Wi-Fi + valid Gemini or OpenAI API key)  
> **Firmware Required:** Generic Firmware `v0.5.3` (`firmware-packages/generic/voicekit-studio-v0.5.3-generic`)  
> **Studio Version:** `v0.7.1.5` (Local Edition or Web Edition — firmware update to `v0.5.3` required for QUICK-04C/04D, NVS configuration preserved)

---

## Summary Table

| Test ID | Title | Result |
|---|---|---|
| `QUICK-01` | Catalogue & Navigation | NON TESTÉ |
| `QUICK-02` | Synthèse vocale (TTS) | NON TESTÉ |
| `QUICK-02B` | Fin automatique TTS, STOP et reprise (v0.7.1.2) | PASS |
| `QUICK-02C` | Changement de voix et écoute en un clic (v0.7.1.3) | NON TESTÉ |
| `QUICK-03A` | Lisibilité de la transcription STT et accents sur CoreS3 (v0.7.1.4 / fw v0.5.2) | NON TESTÉ |
| `QUICK-03B` | Détection locale du silence STT (étape séparée) | NON TESTÉ |
| `QUICK-04A` | Commandes vocales — Écran rouge (`Affiche un écran rouge`) | PASS (à rejouer sur v0.5.3) |
| `QUICK-04B` | Commandes vocales — Cercle (`Affiche un cercle`) | PASS (à rejouer sur v0.5.3) |
| `QUICK-04C` | Commandes vocales — Rejet faux positif (`Il est ouvert.`) | NON TESTÉ |
| `QUICK-04D` | Commandes vocales — Rejets négation, affirmation, composé + 6 autres actions | NON TESTÉ |
| `QUICK-05` | Code source (Voir le code) | NON TESTÉ |
| `QUICK-06` | Non-régression (Assistant & Quiz) | NON TESTÉ |

*(Mark each test as `PASS`, `FAIL`, or `NON TESTÉ` after physical execution on CoreS3.)*

---

## QUICK-01 — Catalogue

- **Actions:**
  1. Connect the M5Stack CoreS3 (running firmware `v0.5.1`) to VoiceKit Studio v0.7.1.
  2. Check the top navigation bar order in French (`Mon assistant | Applications | Mon CoreS3`).
  3. Open `Applications` and verify the 5 cards (`Faire parler le CoreS3`, `Afficher ce que je dis`, `Assistant personnel`, `Commandes vocales`, `Quiz interactif`).
  4. Switch language to `EN` (`My assistant | Applications | My CoreS3`), verify translations, then switch back to `FR`.
- **Expected Result:**
  - Tab order is strictly `Mon assistant | Applications | Mon CoreS3` (and `My assistant | Applications | My CoreS3` in EN).
  - All 5 cards render cleanly with SVG icons (no emojis) and no USB disconnection occurs when switching FR / EN.
- **Status:** `NON TESTÉ`

---

## QUICK-02 — Synthèse vocale (TTS)

- **Actions:**
  1. Open `Faire parler le CoreS3`.
  2. Type a personal sentence, select a compatible voice, and click `Écouter`.
  3. Wait for audio playback on the CoreS3 speaker.
  4. Change the voice, click `Écouter` again, then immediately click `STOP` during playback.
  5. Click `Écouter` once more without restarting the CoreS3.
- **Expected Result:**
  - The CoreS3 speaks the typed sentence clearly on its built-in speaker.
  - Changing the voice works without rebooting.
  - `STOP` interrupts speech immediately, and subsequent playback works cleanly.
- **Status:** `NON TESTÉ`

---

## QUICK-02B — Fin automatique TTS, STOP et reprise (v0.7.1.2)

- **Actions:**
  1. Recharger l’édition locale avec `Ctrl+F5`, vérifier `v0.7.1.2` et reconnecter le CoreS3 si nécessaire (aucun reflashage).
  2. Ouvrir `Applications` → `Faire parler le CoreS3` → `Essayer`.
  3. Avec les mêmes réglages (ex. OpenAI, Ballad, français (France), 81 %), faire lire trois fois de suite : « Bonjour Philippe, le CoreS3 termine cette phrase et je peux relancer la lecture. ». Attendre chaque fois le retour automatique du bouton `Écouter` sans toucher `STOP`.
  4. Lancer une phrase plus longue, interrompre avec `STOP` en pleine parole, puis relancer `Écouter` et laisser finir.
  5. Revenir à `Mon assistant` et vérifier le profil permanent (`Oscar`, `OpenAI`, `Echo`, `français (Suisse)`, `81 %`).
- **Expected Result:**
  - Après chacune des trois lectures, le bouton `Écouter` redevient actif automatiquement, `STOP` se désactive et le statut indique la fin de lecture sans redémarrage.
  - `STOP` interrompt la parole et libère l’interface ; la reprise suivante joue le son et débloque automatiquement `Écouter` à la fin.
  - Le profil permanent `Oscar` (`OpenAI`, `Echo`, `français (Suisse)`, `81 %`) est intégralement préservé.
- **Status:** `PASS`

---

## QUICK-02C — Changement de voix et écoute en un clic (v0.7.1.3)

- **Actions:**
  1. Recharger avec `Ctrl+F5`, vérifier `v0.7.1.3` et ouvrir `Applications` → `Faire parler le CoreS3`. Aucun reflashage.
  2. Garder `OpenAI`, `français (Suisse)` et `81 %`. Saisir « Bonjour Philippe, voici un essai après le changement de voix. ».
  3. Passer de `Echo` à `Ballad`, puis à `Echo`, puis à `Ballad`. Après chaque changement, cliquer immédiatement une seule fois sur `Écouter`. Attendre la fin avant de changer à nouveau.
  4. Si la préparation (« Préparation de la voix… ») est visible assez longtemps, tester `STOP` pendant celle-ci. Vérifier qu'aucune lecture différée ne démarre.
  5. Revenir à `Mon assistant` et vérifier `Oscar`, `Echo`, `français (Suisse)`, `81 %`.
- **Expected Result:**
  - Pour chacune des trois lectures (`Ballad`, `Echo`, `Ballad`), la nouvelle voix est utilisée, exactement une phrase complète est prononcée, aucune alerte rouge de reconnexion n'apparaît et le bouton `Écouter` redevient actif automatiquement.
  - `STOP` pendant la préparation empêche tout démarrage différé.
  - Le profil permanent `Oscar` (`OpenAI`, `Echo`, `français (Suisse)`, `81 %`) est intégralement restauré.
- **Status:** `NON TESTÉ`

---

## QUICK-03A — Lisibilité de la transcription sur CoreS3 (v0.7.1.4 / firmware v0.5.2)

- **Actions:**
  1. Mettre à jour le firmware générique vers `v0.5.2` depuis `Mon CoreS3` → `Maintenance et mises à jour` (préserve la configuration NVS), puis confirmer `v0.5.2` dans `Mon CoreS3` et vérifier `Oscar`, `OpenAI`, `Echo`, `français (Suisse)`, `81 %`.
  2. Ouvrir `Applications` → `Afficher ce que je dis` → `Essayer`. Cliquer sur `Parler`, prononcer « Bonjour, je m'appelle Philippe et j'habite à Genève. », puis `Terminer`.
  3. Comparer le texte reçu sur PC et celui affiché sur l'écran 320 × 240 du CoreS3. Vérifier spécialement le `à`, le `è` de `Genève`, le titre (`Dictée vocale`), le badge (`Terminé`) et l'absence de chevauchement. Photographier l'écran final.
  4. Faire une seconde capture courte « À bientôt. » et vérifier l'absence de résidus de la phrase précédente ainsi que la réaction de la barre de niveau sonore.
- **Expected Result:**
  - Le texte affiché sur le CoreS3 correspond exactement au texte reçu sur PC, accents compris, sans superposition, troncature ni glyphe manquant.
  - Le titre et le badge ne se recouvrent jamais ; aucun résidu de la capture précédente n'apparaît lors de la seconde capture.
- **Status:** `NON TESTÉ`

## QUICK-03B — Détection locale du silence STT (étape séparée)

- **Actions:**
  1. Depuis `Afficher ce que je dis`, cliquer sur `Parler`, rester complètement silencieux 2–3 secondes, puis cliquer sur `Terminer`.
- **Expected Result:**
  - L'enregistrement silencieux est rejeté localement avec un message explicite (« Aucune parole détectée (silence) »), sans réafficher une ancienne transcription ni halluciner de texte.
- **Status:** `NON TESTÉ`

---

## QUICK-04 — Commandes vocales (v0.7.1.5 / firmware v0.5.3)

- **Prérequis mise à jour :**
  1. Mettre à jour le firmware générique vers `v0.5.3` depuis `Mon CoreS3` → `Maintenance et mises à jour` (vérifier la mention de conservation des réglages avant confirmation ; s'arrêter si seule une installation complète avec réinitialisation est proposée).
  2. Après reconnexion, confirmer `v0.5.3` et le profil `Oscar`, `OpenAI`, `Echo`, `français (Suisse)`, `81 %`.
- **Actions (QUICK-04C & QUICK-04D — rejets stricts) :**
  1. Ouvrir `Applications` → `Commandes vocales`.
  2. Prononcer successivement :
     - `QUICK-04C` : « Il est ouvert. » → rejet, aucune action (pas d'écran vert).
     - `QUICK-04D-1` : « Ne mets pas de rouge. » → rejet de la négation (pas d'écran rouge).
     - `QUICK-04D-2` : « Le ballon est rond. » → rejet de l'affirmation (pas de cercle).
     - `QUICK-04D-3` : « Affiche un cercle bleu. » → rejet intégral (« Une seule commande à la fois. », ni cercle ni écran bleu).
- **Actions (QUICK-04A, QUICK-04B et 6 autres actions) :**
  1. Rejouer `QUICK-04A` (« Affiche un écran rouge ») puis `QUICK-04B` (« Affiche un cercle »).
  2. Contrôler les six autres actions (`Affiche un écran bleu`, `Affiche un écran vert`, `Affiche un carré`, `Efface l'écran`, `Augmente le volume`, `Diminue le volume` à un niveau confortable), puis revenir au réglage initial (`81 %`) et vérifier le profil `Oscar`.
- **Expected Result:**
  - Les 4 phrases invalides affichent la transcription exacte et un rejet explicite dans Studio, sans aucun changement de couleur, forme ou volume sur le CoreS3.
  - Les 8 actions autorisées fonctionnent sur le CoreS3 et le profil permanent reste intact.
- **Status:** `NON TESTÉ`

---

## QUICK-05 — Code source (Voir le code)

- **Actions:**
  1. From `Faire parler le CoreS3`, modify the text or volume, then click `Voir le code`.
  2. Verify the displayed C++ code reflects your modified parameters and contains no personal API key or Wi-Fi password.
  3. Click `Copier le code` and/or `Télécharger l'exemple` (and `Télécharger secrets.example.h`).
- **Expected Result:**
  - Modal opens with local C++ syntax highlighting.
  - Modified parameters appear properly escaped in the C++ code.
  - Copy and download succeed with zero personal credentials included.
- **Status:** `NON TESTÉ`

---

## QUICK-06 — Non-régression (Assistant & Quiz)

- **Actions:**
  1. Click `← Retour aux applications`, then open `Mon assistant`.
  2. Perform a normal voice conversation with the CoreS3.
  3. Open `Applications` → `Quiz interactif`, verify default language matches UI language, and run `Essayer sur mon CoreS3`.
  4. Stop preview and verify Wi-Fi, API keys, assistant name, voice, and volume are all preserved.
- **Expected Result:**
  - Assistant conversation works normally after using interactive examples.
  - Interactive Quiz launches and stops cleanly, and all previous CoreS3 settings remain intact.
- **Status:** `NON TESTÉ`
