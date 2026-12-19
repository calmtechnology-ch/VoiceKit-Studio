# Guide de validation rapide — VoiceKit Studio v0.7.2

> **Matériel cible :** M5Stack CoreS3 (un second CoreS3 est conseillé pour les essais autonomes afin de préserver le firmware Studio sur la carte principale)  
> **Firmware Studio :** `v0.5.3` (inchangé — aucun flash requis pour utiliser l’export PlatformIO)  
> **Version Studio :** `v0.7.2` (Local Edition et Web Edition statique) · `VoiceKit v0.6.7.2`

---

## Tableau récapitulatif

| Test | Objet | Résultat |
|---|---|---|
| `QUICK-05A` | Export `VoiceKit-TTS.zip` depuis *Faire parler le CoreS3* (Ballad, 67 %) | NON TESTÉ |
| `QUICK-05B` | Extraction et premier `Build` PlatformIO sans clé et sans carte | NON TESTÉ |
| `QUICK-05C` | Upload sur un second CoreS3 (facultatif si une seule carte) | NON TESTÉ |
| `QUICK-05D` | Vérification des 4 autres projets + quiz tactile hors ligne | NON TESTÉ |
| `QUICK-06` | Non-régression finale (Assistant & Quiz dans Studio) | NON TESTÉ |

---

## QUICK-05A — Télécharger `VoiceKit-TTS.zip` avec vos réglages

1. Ouvrir **Applications** → **Faire parler le CoreS3**.
2. Saisir la phrase souhaitée (ex. *« Bonjour Philippe, ceci est mon premier exemple VoiceKit. »*), régler **OpenAI**, voix **Ballad**, langue **français (Suisse)** et volume **67 %**.
3. Cliquer sur **Voir le code**.
4. Vérifier dans **Votre projet** : `M5Stack CoreS3`, `PlatformIO / Arduino C++17`, `VoiceKit v0.6.7.2`, `OpenAI`, `Ballad`, `français (Suisse)`, `67 %` et l’aperçu du texte.
5. Vérifier que le bouton **Télécharger le projet PlatformIO (.zip)** est visible sans défilement et que la section **Explorer le code source** est repliée par défaut.
6. Cliquer sur **Télécharger le projet PlatformIO (.zip)** et vérifier la réception de `VoiceKit-TTS.zip`.

**Résultat attendu :** Une seule archive `VoiceKit-TTS.zip` téléchargée, aucune clé personnelle exportée, aucune commande USB envoyée au CoreS3.

---

## QUICK-05B — Premier `Build` PlatformIO sans clé ni carte

1. Décompresser `VoiceKit-TTS.zip`.
2. Ouvrir directement le dossier `VoiceKit-TTS` (celui qui contient `platformio.ini`) dans **VS Code** avec **PlatformIO IDE**.
3. Sans créer `include/secrets.h` et sans brancher de carte, lancer **PlatformIO : Build** (ou `pio run`).

**Résultat attendu :** Compilation terminée en **SUCCESS** dès le premier essai, sans téléchargement manuel ni modification de fichier.

---

## QUICK-05C — Téléversement autonome sur un second CoreS3 *(facultatif)*

> **Important :** Téléverser un projet autonome remplace le firmware VoiceKit Studio sur la carte ciblée. Si vous n’avez qu’un seul CoreS3, conservez cet essai facultatif (vous pouvez toutefois réinstaller le firmware générique à tout moment via **Installation & récupération** dans Studio).

1. Copier `include/secrets.example.h` vers `include/secrets.h` et renseigner `WIFI_SSID`, `WIFI_PASSWORD` et `OPENAI_API_KEY` (ou `GEMINI_API_KEY`).
2. Déconnecter la carte dans VoiceKit Studio afin de libérer le port série.
3. Lancer **PlatformIO : Upload** (ou `pio run -t upload`).
4. Écouter la phrase prononcée par le CoreS3, puis toucher l’écran pour arrêter ou rejouer.

---

## QUICK-05D — Quatre autres projets et quiz tactile hors ligne

1. Télécharger depuis **Voir le code** les quatre autres archives :
   - `VoiceKit-STT.zip`
   - `VoiceKit-Assistant-CoreS3.zip`
   - `VoiceKit-Commandes.zip`
   - `VoiceKit-Quiz.zip` (après avoir choisi un thème distinct du défaut, ex. *Sciences*, et plus de 2 questions)
2. Vérifier que chaque archive s’extrait dans un dossier racine unique contenant `platformio.ini` et compile via `pio run` sans clé.
3. Pour **Quiz interactif** : vérifier que le programme reste 100 % jouable en mode tactile A/B/C sans Wi-Fi ni clé API, même lorsque la lecture vocale a été demandée.
4. Pour **Commandes vocales** : vérifier la présence du volume dans `include/AppConfig.h`, de la grammaire stricte FR/EN dans `include/Commandes.h` et du mode tactile local sans clé.

---

## QUICK-06 — Non-régression finale (Assistant & Quiz)

1. Revenir à **Mon assistant** dans VoiceKit Studio et vérifier que le profil permanent (`Oscar`, voix, langue, volume) est intact.
2. Vérifier une conversation vocale normale avec le CoreS3 sous firmware Studio `v0.5.3`.
3. Ouvrir **Applications** → **Quiz interactif**, lancer **Essayer sur mon CoreS3**, puis arrêter l’essai et vérifier qu’aucun réglage permanent n’a été altéré.
