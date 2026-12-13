# VoiceKit Studio v0.5.2 — Connexion intelligente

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
2. Ouvrez toujours la même adresse locale **`http://127.0.0.1:3000`** dans **Google Chrome** ou **Microsoft Edge**.
3. **Première utilisation** : branchez votre CoreS3 en USB, cliquez sur **Connecter mon CoreS3** et sélectionnez-le dans la fenêtre du navigateur. Cette autorisation de sécurité du navigateur n'est généralement nécessaire qu'une seule fois.
4. **Utilisations suivantes (connexion intelligente)** : branchez votre CoreS3 et ouvrez VoiceKit Studio — l'application reconnaît automatiquement votre appareil déjà autorisé, lit sa configuration réelle et ouvre directement **Mon assistant** (ou **Configuration** s'il manque le Wi-Fi ou une clé IA).
   - Si vous branchez votre CoreS3 alors que VoiceKit Studio est déjà ouvert, la connexion démarre automatiquement sans clic supplémentaire.
   - Si plusieurs CoreS3 compatibles sont branchés simultanément, VoiceKit Studio vous propose une petite fenêtre élégante pour choisir lequel utiliser.

> **Bon à savoir :** Les autorisations USB Web Serial sont gérées par Chrome / Edge et sont liées au **navigateur** et à l'**origine Web exacte** (`http://127.0.0.1:3000`). Utiliser toujours cette même adresse garantit la reconnexion automatique.

---

## Questions courantes sur la connexion USB

- **Choisir un autre CoreS3** : déconnectez l'appareil actif depuis **Mon CoreS3 → Déconnecter**, puis cliquez sur **Choisir un autre appareil** (ou branchez plusieurs CoreS3 pour utiliser le sélecteur intégré).
- **Port occupé** : si une autre application (PlatformIO Serial Monitor, Arduino IDE ou un second onglet VoiceKit Studio) utilise déjà le port USB, fermez-la puis cliquez sur **Réessayer**.
- **Réautoriser un appareil** : si vous avez supprimé les autorisations série dans Chrome/Edge ou changé de navigateur, cliquez simplement sur **Connecter mon CoreS3** pour sélectionner de nouveau votre CoreS3.

---

## Parler à votre assistant

- Cliquez sur **🎙 PARLER** (ou touchez l'écran de votre CoreS3), posez votre question, puis cliquez sur **TERMINER**.
- Personnalisez votre assistant en cliquant directement sur les mots jaune-vert (nom, service IA, langue, voix, volume, personnalité, instructions).
- Vos modifications sont **appliquées et enregistrées automatiquement** sur le CoreS3 après 2 secondes.
- Débranchez le câble USB : votre CoreS3 fonctionne désormais **en autonomie sans ordinateur**.

---

## Documentation utilisateur

- [docs/QUICK_TEST_V052.md](docs/QUICK_TEST_V052.md) — Vérification rapide sur votre CoreS3 (v0.5.2)
- [docs/V052_IMPLEMENTATION_REPORT.md](docs/V052_IMPLEMENTATION_REPORT.md) — Rapport d'implémentation v0.5.2
- [docs/FIRST_SETUP.md](docs/FIRST_SETUP.md) — Guide de première utilisation et connexion intelligente
- [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md) — Protection de vos identifiants Wi-Fi et clés API
- [docs/CONFIG_SYNCHRONIZATION.md](docs/CONFIG_SYNCHRONIZATION.md) — Synchronisation PC ↔ CoreS3

---

## Documentation développeur

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture Web `v0.5.2` (connexion intelligente, 2 vues connectées, auto-save, `viewRouter`) & Firmware `v0.4.0` (`VoiceKit v0.6.7.2`)
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md) — Plan de tests automatisés et matériels
- [docs/PROTOCOL.md](docs/PROTOCOL.md) — Protocole USB NDJSON v1
- [docs/GENERIC_FIRMWARE.md](docs/GENERIC_FIRMWARE.md) — Build du firmware générique sans secrets (`npm run firmware:build:generic`)
- [docs/WEB_FLASHER.md](docs/WEB_FLASHER.md) & [docs/FIRMWARE_PACKAGING.md](docs/FIRMWARE_PACKAGING.md) — Flasheur Web (`esptool-js`) et packaging

### Commandes développeur

```powershell
npm test                       # Exécuter les tests unitaires Node.js (70 tests)
npm run test:e2e               # Exécuter les tests navigateur Playwright/Chromium (25 tests)
npm run firmware:build:generic # Compiler le paquet firmware générique sans secrets
npm run firmware:build         # Compiler un paquet personnel local (exclu de Git)
```

> **Compatibilité firmware :** VoiceKit Studio `v0.5.2` fonctionne directement avec le firmware `v0.4.0` (protocole NDJSON v1, `VoiceKit v0.6.7.2`). **Aucun reflashage ni réinitialisation du CoreS3 n'est requis.**

---

## Projets liés

- [VoiceKit](https://github.com/calmtechnology-ch/VoiceKit) — Bibliothèque vocale C++17 / Arduino pour M5Stack CoreS3 (`v0.6.7.2`)
