# VoiceKit-Studio v0.3.0 — Unified Studio & Web Flasher

Application Web locale permettant **d'installer le firmware, configurer, personnaliser, tester et sauvegarder** un assistant vocal [VoiceKit](https://github.com/calmtechnology-ch/VoiceKit) directement sur un **M5Stack CoreS3 (ESP32-S3)** connecté en USB via **Web Serial API** — depuis une interface unique à phrases interactives, sans modifier le code C++, sans recompiler et sans reflasher à chaque réglage.

Toutes les opérations vocales (synthèse vocale, capture microphone, rejet du silence, conversation IA, diagnostics matériels) et de flashage (`esptool-js`) sont exécutées **réellement sur le CoreS3**. Aucun mode démonstration ni simulation.

---

## Architecture

- **Firmware CoreS3 (`firmware/`)** : C++17 / Arduino / PlatformIO (`v0.1.0.2`), basé sur `VoiceKit v0.6.7.2` (`VoxCoreVoice` + `VoiceInteractionController` + `VoiceCaptureValidator`), `M5Unified` / `M5GFX` (affichage tactile autonome 320×240 à rotation native `0`), `ArduinoJson v7` et `Preferences` (NVS).
- **Serveur local (`server.js`)** : Node.js natif (aucun CDN), écoute sur `http://127.0.0.1:3000`, sert l'interface Web, `/api/profiles` et le bundle local `esptool-js`.
- **Interface Web unifiée (`public/`)** : HTML5 / CSS / JavaScript vanilla ES Modules avec configuration par phrases interactives (`Conversation`, `Personnalité`, `Écoute`, `Audio`, `Actions`, `Connexion`, `Avancé`), application automatique en RAM (`configSyncController.js`), panneau **CoreS3 en direct** et **flasheur Web intégré** (`⚡ Firmware`, chargement différé).
- **Profils préconfigurés (`profiles/`)** : 6 profils JSON prêts à l'emploi + gestion complète des profils personnalisés sur ce PC, strictement sans secrets.

Voir aussi [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/PROTOCOL.md](docs/PROTOCOL.md), [docs/INTERACTIVE_CONFIGURATION.md](docs/INTERACTIVE_CONFIGURATION.md), [docs/WEB_FLASHER.md](docs/WEB_FLASHER.md), [docs/FIRMWARE_PACKAGING.md](docs/FIRMWARE_PACKAGING.md), [docs/QUICK_TEST_V030.md](docs/QUICK_TEST_V030.md) et [docs/V030_IMPLEMENTATION_REPORT.md](docs/V030_IMPLEMENTATION_REPORT.md).

---

## Matériel nécessaire

- 1 × **M5Stack CoreS3** (ESP32-S3, 16 Mo Flash, 8 Mo PSRAM, écran tactile 320×240, micro ES7210, haut-parleur AW88298)
- 1 × câble **USB-C data** fiable relié au PC
- 1 × réseau Wi-Fi 2,4 GHz avec accès Internet
- 1 × clé API **Google Gemini** et/ou **OpenAI Realtime**

---

## Installation (Windows 11)

### 1. Installer Node.js
Installer **Node.js LTS (18+)** depuis [nodejs.org](https://nodejs.org/). Vérifier dans PowerShell :
```powershell
node -v
npm -v
```

### 2. Installer PlatformIO
Installer PlatformIO Core (via VS Code Extension PlatformIO IDE ou Python `pip install platformio`). Vérifier :
```powershell
pio --version
```

### 3. Configurer les identifiants (secrets)
Copier `firmware/include/secrets.example.h` vers `firmware/include/secrets.h` :
```powershell
Copy-Item firmware\include\secrets.example.h firmware\include\secrets.h
```
Éditer `firmware/include/secrets.h` avec vos identifiants :
```cpp
#define WIFI_SSID       "VotreSSID"
#define WIFI_PASSWORD   "VotreMotDePasse"
#define GEMINI_API_KEY  "VotreCleGemini"
#define OPENAI_API_KEY  "VotreCleOpenAI"
```
> **Sécurité** : `firmware/include/secrets.h` est ignoré par Git (`.gitignore`). Les clés API ne sont jamais transmises au navigateur, jamais stockées en NVS et jamais exportées dans les profils JSON ou diagnostics.

---

## Compilation et téléversement du firmware

### Compiler
```powershell
pio run -d firmware
```

### Préparer un paquet de firmware pour le flasheur Web
```powershell
npm run firmware:build
```
Génère un paquet vérifié (manifeste + empreintes SHA-256) dans `firmware-packages/local/` (exclu de Git), utilisable directement depuis le bouton **⚡ Firmware** de l'interface Web sans Python ni PlatformIO lors du flashage.

---

## Démarrage de l'application Web

### Méthode rapide (Windows 11)
Double-cliquer sur **`start.bat`** à la racine du projet : le serveur démarre et ouvre automatiquement `http://127.0.0.1:3000`.

### Méthode manuelle
```powershell
npm install
npm start
```
Puis ouvrir **Google Chrome** ou **Microsoft Edge** sur :
```
http://127.0.0.1:3000
```

---

## Utilisation

1. **Installer ou mettre à jour le firmware (si besoin)** : Cliquer sur **⚡ Firmware** dans l'en-tête pour flasher un paquet local compatible directement depuis Chrome ou Edge.
2. **Connexion USB** : Cliquer sur **« Connecter »** et sélectionner le port série USB du CoreS3.
3. **Première conversation** : Vérifier que le Wi-Fi est connecté (pastille verte), puis cliquer sur **« PARLER »** (sur le CoreS3 ou dans le panneau en direct), parler, puis cliquer sur **« TERMINER »**. Pendant le traitement ou la réponse, le bouton passe en **« ANNULER »** ou **« STOP »**.
4. **Personnaliser en direct** : Cliquer sur les mots jaune-vert (fournisseur, langue, voix, volume, profil, instructions). Les modifications compatibles sont **appliquées automatiquement en RAM** sur le CoreS3 sans écriture NVS automatique.
5. **Créer un profil sur ce PC** : Dans **Personnalité**, ouvrir le menu des profils puis cliquer sur **« + Créer un profil »** pour sauvegarder ta configuration localement (sans secrets).
6. **Enregistrer ou Restaurer** : Cliquer sur **« Enregistrer »** pour conserver durablement la configuration sur le CoreS3 après redémarrage, ou sur **« Restaurer »** pour revenir aux derniers réglages enregistrés.
7. **Utilisation autonome** : Débrancher le câble USB ; le CoreS3 continue de fonctionner de manière autonome sur batterie et Wi-Fi avec le dernier profil enregistré.

---

## Résolution des problèmes courants

### Port série occupé lors de la connexion Chrome
Si Chrome affiche *« Port série occupé »* ou *« Failed to open serial port »* :
- **Fermez le moniteur série PlatformIO** (`pio device monitor` ou l'onglet Serial Monitor dans VS Code) ainsi que toute autre application utilisant le port COM (Arduino IDE, PuTTY, Tera Term).
- Un seul programme à la fois peut ouvrir le port USB CDC sous Windows 11.

### Web Serial indisponible
- Utilisez **Google Chrome** ou **Microsoft Edge** sur PC (Firefox et Safari ne supportent pas Web Serial API).
- Accédez bien via `http://127.0.0.1:3000` (contexte sécurisé local).

### Modification des instructions système en mode conversation
- Dans **VoiceKit v0.6.7.2**, `VoxCoreVoice::setSystemInstruction()` ne met pas à jour `_config.conversationInstruction` à chaud. Après avoir modifié la personnalité, cliquez sur **Enregistrer sur le CoreS3** puis redémarrez le CoreS3 pour activer pleinement les nouvelles instructions conversationnelles.

---

## Limites connues (v0.3.0)

- Firmware CoreS3 inchangé (`v0.1.0.2` / `VoiceKit v0.6.7.2`) : aucun reflashage requis pour passer de v0.2.0.1 à v0.3.0.
- Les secrets Wi-Fi et clés API restent compilés dans `firmware/include/secrets.h` : un firmware générique sans secrets nécessite un mécanisme de configuration post-flashage (prévu pour une version ultérieure).
- Mode d'interaction actif : **Push-to-Talk à 2 clics** uniquement.
- Les **actions personnalisées** (GPIO, MQTT, domotique) ne sont pas encore supportées par le firmware actuel.
- Pas de réglage natif du débit de parole (`speakingRate`) ni du gain matériel ES7210 dans l'API publique de VoiceKit v0.6.7.2.
- Aucun serveur Web embarqué sur l'ESP32.

---

## Projets liés

- [VoiceKit](https://github.com/calmtechnology-ch/VoiceKit) (bibliothèque vocale C++17 / Arduino pour M5Stack CoreS3 — version utilisée : `v0.6.7.2`)
- [VoiceGUI-Lab](https://github.com/calmtechnology-ch/VoiceGUI-Lab) (référence protocole NDJSON et client Web Serial — `v0.2.0`)
