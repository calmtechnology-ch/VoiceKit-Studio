# Quick Hardware Test Plan — VoiceKit Studio v0.7.1.3

> **Target Hardware:** M5Stack CoreS3 (USB-C data cable + 2.4 GHz Wi-Fi + valid Gemini or OpenAI API key)  
> **Firmware Required:** Generic Firmware `v0.5.1` (`firmware-packages/generic/voicekit-studio-v0.5.1-generic`)  
> **Studio Version:** `v0.7.1.3` (Local Edition or Web Edition — no reflash required)

---

## Summary Table

| Test ID | Title | Result |
|---|---|---|
| `QUICK-01` | Catalogue & Navigation | NON TESTÉ |
| `QUICK-02` | Synthèse vocale (TTS) | NON TESTÉ |
| `QUICK-02B` | Fin automatique TTS, STOP et reprise (v0.7.1.2) | PASS |
| `QUICK-02C` | Changement de voix et écoute en un clic (v0.7.1.3) | NON TESTÉ |
| `QUICK-03` | Reconnaissance vocale (STT) | NON TESTÉ |
| `QUICK-04` | Commandes vocales | NON TESTÉ |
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

## QUICK-03 — Reconnaissance vocale (STT)

- **Actions:**
  1. Open `Afficher ce que je dis`.
  2. Click `Parler`, speak a clear sentence into the CoreS3 microphone, then click `Terminer`.
  3. Observe the sound level bar, the CoreS3 screen, and the transcription in Studio.
  4. Click `Parler` again, remain completely silent for 2–3 seconds, then click `Terminer`.
- **Expected Result:**
  - Spoken sentence is captured by the CoreS3 microphone and transcribed accurately in Studio and on the CoreS3 screen.
  - Silent recording is rejected locally with an explicit silence message (no hallucinated text).
- **Status:** `NON TESTÉ`

---

## QUICK-04 — Commandes vocales

- **Actions:**
  1. Open `Commandes vocales`.
  2. Click `Dire une commande`, say « Affiche un écran rouge », then click `Terminer`.
  3. Verify the CoreS3 screen turns red and Studio displays `set_screen_color` / `red`.
  4. Click `Dire une commande`, say « Affiche un cercle », then click `Terminer`.
  5. Verify the CoreS3 draws a circle and Studio displays `draw_shape` / `circle`.
- **Expected Result:**
  - Both commands are recognized and executed directly on the CoreS3 screen.
  - Studio shows the transcription, recognized command, parameter, and execution result.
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
