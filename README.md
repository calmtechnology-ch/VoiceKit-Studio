# VoiceKit Studio v0.5.0 — Simplicité

**VoiceKit Studio** transforme votre **M5Stack CoreS3** en assistant vocal autonome en quelques minutes, sans connaissances en programmation ni manipulation technique.

---

## Ce dont vous avez besoin

- 1 × **M5Stack CoreS3**
- 1 × câble **USB-C data** relié à votre ordinateur
- 1 × réseau **Wi-Fi 2,4 GHz** avec accès Internet
- 1 × clé API **Google Gemini** ou **OpenAI** (une seule suffit pour commencer)
- **Google Chrome** ou **Microsoft Edge** sur PC (Windows 11 recommandé) et **Node.js LTS (18+)**

---

## Démarrer VoiceKit Studio

1. Double-cliquez sur **`start.bat`** (ou lancez `npm install` puis `npm start`).
2. Ouvrez `http://127.0.0.1:3000` dans **Google Chrome** ou **Microsoft Edge**.
3. Branchez votre CoreS3 en USB et cliquez sur **Connecter mon CoreS3**.
4. Laissez-vous guider :
   - Si VoiceKit n'est pas encore installé, l'application propose son installation en un clic.
   - Si le Wi-Fi ou votre service IA manque, une page unique vous guide étape par étape.
   - Si votre CoreS3 est déjà configuré, vous arrivez directement dans le **Studio**.

---

## Parler à votre assistant

- Cliquez sur **🎙 PARLER** (ou touchez l'écran de votre CoreS3), posez votre question, puis cliquez sur **TERMINER**.
- Personnalisez votre assistant en cliquant directement sur les mots jaune-vert (nom, service IA, langue, voix, volume, personnalité, instructions).
- Vos modifications sont **appliquées et enregistrées automatiquement** sur le CoreS3 après 2 secondes.
- Débranchez le câble USB : votre CoreS3 fonctionne désormais **en autonomie sans ordinateur**.

---

## Documentation utilisateur

- [docs/FIRST_SETUP.md](docs/FIRST_SETUP.md) — Guide de première utilisation pas à pas
- [docs/QUICK_TEST_V050.md](docs/QUICK_TEST_V050.md) — 3 tests rapides sur votre CoreS3
- [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md) — Protection de vos identifiants Wi-Fi et clés API
- [docs/CONFIG_SYNCHRONIZATION.md](docs/CONFIG_SYNCHRONIZATION.md) — Synchronisation PC ↔ CoreS3

---

## Documentation développeur

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture Web `v0.5.0` (3 vues, auto-save, `viewRouter`) & Firmware `v0.4.0` (`VoiceKit v0.6.7.2`)
- [docs/PROTOCOL.md](docs/PROTOCOL.md) — Protocole USB NDJSON v1
- [docs/GENERIC_FIRMWARE.md](docs/GENERIC_FIRMWARE.md) — Build du firmware générique sans secrets (`npm run firmware:build:generic`)
- [docs/WEB_FLASHER.md](docs/WEB_FLASHER.md) & [docs/FIRMWARE_PACKAGING.md](docs/FIRMWARE_PACKAGING.md) — Flasheur Web (`esptool-js`) et packaging

### Commandes développeur

```powershell
npm test                       # Exécuter la suite de tests automatisés
npm run firmware:build:generic # Compiler le paquet firmware générique sans secrets
npm run firmware:build         # Compiler un paquet personnel local (exclu de Git)
```

> **Compatibilité firmware :** VoiceKit Studio `v0.5.0` fonctionne directement avec le firmware `v0.4.0` (protocole NDJSON v1). Aucun reflashage du CoreS3 n'est requis si votre appareil exécute déjà la v0.4.0.

---

## Projets liés

- [VoiceKit](https://github.com/calmtechnology-ch/VoiceKit) — Bibliothèque vocale C++17 / Arduino pour M5Stack CoreS3 (`v0.6.7.2`)
