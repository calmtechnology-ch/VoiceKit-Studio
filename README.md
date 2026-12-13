# VoiceKit Studio v0.6.0 — Web Edition

**VoiceKit Studio** transforme votre **M5Stack CoreS3** en assistant vocal autonome en quelques minutes, sans connaissances en programmation ni manipulation technique.

À partir de la **v0.6.0**, VoiceKit Studio est produit en **deux éditions à partir du même code source** :
- **Web Edition** (`dist-web/`) : application Web statique HTTPS autonome, utilisable directement depuis le navigateur sans installer Node.js, Python, PlatformIO ni Arduino IDE.
- **Local Edition** (`server.js` / `start.bat`) : édition locale historique conservée à l'identique (`http://127.0.0.1:3000`).

---

## Ce dont vous avez besoin

- 1 × **M5Stack CoreS3**
- 1 × câble **USB-C data** relié à votre ordinateur
- 1 × réseau **Wi-Fi 2,4 GHz** avec accès Internet
- 1 × clé API **Google Gemini** ou **OpenAI** (une seule suffit pour commencer)
- **Google Chrome** ou **Microsoft Edge** sur ordinateur (Windows 11 recommandé)

---

## Utilisateur

1. **Ouvrir VoiceKit Studio** dans **Google Chrome** ou **Microsoft Edge** :
   - **Web Edition (HTTPS)** : la cible de publication GitHub Pages est `https://calmtechnology-ch.github.io/VoiceKit-Studio/` *(en cours de préparation — disponible une fois le déploiement manuel validé et vérifié)*. En prévisualisation locale statique : `npm run preview:web -- --base-path /VoiceKit-Studio --port 4173`.
   - **Local Edition** : double-cliquez sur **`start.bat`** et ouvrez **`http://127.0.0.1:3000`**.
2. **Brancher votre CoreS3** en USB-C et cliquer sur **Connecter mon CoreS3** pour autoriser le port USB dans le navigateur (une seule fois par adresse).
3. **Installer VoiceKit si votre CoreS3 est vierge** : cliquez sur **Installer ou récupérer VoiceKit** directement depuis le navigateur (aucun téléchargement manuel ni compilation).
4. **Configurer le Wi-Fi et votre service IA** (Gemini ou OpenAI), puis personnaliser votre assistant via les phrases interactives (sauvegarde automatique après 2 secondes).
5. **Parler à votre assistant** (**🎙 PARLER**), puis débranchez le câble USB : votre CoreS3 fonctionne désormais **en autonomie sans ordinateur**.

> **Transfert de profils entre l'édition locale et l'édition Web :** Les profils personnalisés sont conservés localement dans le navigateur (sans aucun secret ni compte Cloud). Utilisez **Mon CoreS3 → Gérer mes assistants → Exporter JSON / Importer JSON** pour les transférer d'une édition à l'autre.

---

## Développeur

Pour exécuter et modifier VoiceKit Studio en local (Node.js LTS 18+) :

```powershell
npm install
npm start                      # Démarrer la Local Edition sur http://127.0.0.1:3000
npm test                       # Exécuter les tests unitaires Node.js (75 tests)
npm run test:e2e               # Exécuter les tests navigateur Local Edition (25 tests)
npm run firmware:build:generic # Compiler le paquet firmware générique sans secrets
npm run firmware:build         # Compiler un paquet personnel local (exclu de Git)
```

> **Compatibilité firmware :** VoiceKit Studio `v0.6.0` fonctionne directement avec le firmware `v0.4.0` (protocole NDJSON v1, `VoiceKit v0.6.7.2`). **Aucun reflashage ni réinitialisation du CoreS3 n'est requis.**

---

## Mainteneur

Pour générer, vérifier, prévisualiser et préparer la publication de la **Web Edition** (`dist-web/`) :

```powershell
npm run build:web              # Générer dist-web/ (autonome, reproductible, avec firmware générique)
npm run verify:web             # Contrôler intégrité, SHA-256, CSP, zéro secret et zéro /api/*
npm run preview:web -- --base-path /VoiceKit-Studio --port 4173
npm run test:web               # Exécuter les tests navigateur Playwright exclusivement sur dist-web/
```

Le déploiement GitHub Pages est préparé dans **`.github/workflows/deploy-web.yml`** (déclenchement manuel `workflow_dispatch`, sans publication automatique sur `push`). Voir [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md).

---

## Documentation

### Utilisateur
- [docs/WEB_EDITION.md](docs/WEB_EDITION.md) — Présentation de la Web Edition et compatibilité navigateur
- [docs/QUICK_TEST_V060.md](docs/QUICK_TEST_V060.md) — Test matériel rapide `QUICK-01` avant publication
- [docs/FIRST_SETUP.md](docs/FIRST_SETUP.md) — Guide de première utilisation et connexion intelligente
- [docs/WEB_SECURITY.md](docs/WEB_SECURITY.md) & [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md) — Confidentialité, CSP et limites de sécurité
- [docs/CONFIG_SYNCHRONIZATION.md](docs/CONFIG_SYNCHRONIZATION.md) — Synchronisation PC ↔ CoreS3

### Développeur & Mainteneur
- [docs/V060_IMPLEMENTATION_REPORT.md](docs/V060_IMPLEMENTATION_REPORT.md) — Rapport complet d'implémentation et de validation v0.6.0
- [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md) — Génération, vérification et publication GitHub Pages
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture unifiée (Local Edition + Web Edition) & Firmware `v0.4.0`
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md) — Plan de tests automatisés et matériels
- [docs/PROTOCOL.md](docs/PROTOCOL.md) — Protocole USB NDJSON v1
- [docs/GENERIC_FIRMWARE.md](docs/GENERIC_FIRMWARE.md) & [docs/WEB_FLASHER.md](docs/WEB_FLASHER.md) — Firmware générique et flasheur Web (`esptool-js`)

---

## Projets liés

- [VoiceKit](https://github.com/calmtechnology-ch/VoiceKit) — Bibliothèque vocale C++17 / Arduino pour M5Stack CoreS3 (`v0.6.7.2`)
