<p align="right">
  <a href="README.md">English</a> | <strong>Français</strong>
</p>

<div align="center">

# VoiceKit Studio

**Créez votre propre assistant vocal IA en quelques minutes.**  
Aucune programmation nécessaire.

[![Dernière Release](https://img.shields.io/github/v/release/calmtechnology-ch/VoiceKit-Studio?label=Release)](https://github.com/calmtechnology-ch/VoiceKit-Studio/releases/latest)
[![Licence : MIT](https://img.shields.io/badge/License-MIT-blue.svg)](#licence)
![Plateforme : ESP32-S3](https://img.shields.io/badge/Platform-ESP32--S3-00979D.svg)
![Matériel : M5Stack CoreS3](https://img.shields.io/badge/Hardware-M5Stack%20CoreS3-007ACC.svg)
![Langues : EN / FR](https://img.shields.io/badge/Languages-EN%20%2F%20FR-4CAF50.svg)

<br />

### [🚀 Lancer VoiceKit Studio](https://calmtechnology-ch.github.io/VoiceKit-Studio/)

[Dernière Release (v0.6.1)](https://github.com/calmtechnology-ch/VoiceKit-Studio/releases/latest) · [Démarrage rapide](#démarrage-rapide) · [Documentation](#documentation)

</div>

<br />

![Écran d'accueil de VoiceKit Studio](docs/images/fr/home.png)

---

## Qu'est-ce que VoiceKit Studio ?

**VoiceKit Studio** transforme un **M5Stack CoreS3** en assistant vocal IA autonome directement depuis votre navigateur Web — sans programmation, sans environnement de développement et sans logiciel à installer.

Branchez votre CoreS3 en USB-C, installez le firmware VoiceKit si nécessaire, configurez votre réseau Wi-Fi et votre fournisseur IA (**Google Gemini** ou **OpenAI**), puis personnalisez le nom, la voix, la langue et la personnalité de votre assistant. Une fois la configuration enregistrée, débranchez le câble USB : votre CoreS3 fonctionne en toute autonomie.

### Exemples interactifs et export PlatformIO autonome (branche `v0.7.2`)

VoiceKit Studio propose un catalogue pédagogique **Applications** (`Mon assistant | Applications | Mon CoreS3`) permettant de découvrir, essayer directement sur votre CoreS3, comprendre et exporter **5 projets PlatformIO autonomes (.zip)** prêts à ouvrir dans VS Code + PlatformIO IDE et à compiler dès le premier Build (sans clé API requise pour compiler) :
1. **Faire parler le CoreS3** (*Synthèse vocale — TTS* → `VoiceKit-TTS.zip`)
2. **Afficher ce que je dis** (*Reconnaissance vocale — STT* → `VoiceKit-STT.zip`)
3. **Assistant personnel** (*Conversation vocale bidirectionnelle* → `VoiceKit-Assistant-CoreS3.zip`)
4. **Commandes vocales** (*STT cloud + liste fermée de 8 actions locales sécurisées + mode tactile hors ligne* → `VoiceKit-Commandes.zip`)
5. **Quiz interactif** (*Interface tactile 100 % hors ligne + TTS optionnel + machine à états et score autonome* → `VoiceKit-Quiz.zip`)

Voir [docs/INTERACTIVE_EXAMPLES.md](docs/INTERACTIVE_EXAMPLES.md), [docs/QUICK_TEST_V072.md](docs/QUICK_TEST_V072.md), [docs/VOICEKIT_EXAMPLES_ANALYSIS.md](docs/VOICEKIT_EXAMPLES_ANALYSIS.md) et [docs/ADDING_AN_EXAMPLE.md](docs/ADDING_AN_EXAMPLE.md).

---

## Comment ça fonctionne

VoiceKit Studio sépare clairement la phase de configuration de l'utilisation quotidienne. L'ordinateur n'est nécessaire que pour installer le firmware, configurer votre assistant ou modifier ses réglages par la suite.

```mermaid
flowchart TB
  subgraph P1["Phase 1 — Configuration (USB)"]
    direction LR
    Browser["Navigateur Web"] --> Studio["VoiceKit Studio"]
    Studio --> USB["Connexion USB (Web Serial)"]
    USB --> CoreS3A["M5Stack CoreS3"]
    CoreS3A --> Save["Configuration et sauvegarde"]
  end

  subgraph P2["Phase 2 — Utilisation autonome (sans PC)"]
    direction LR
    User["Utilisateur"] <--> CoreS3B["M5Stack CoreS3"]
    CoreS3B <--> WiFi["Wi-Fi (2,4 GHz)"]
    WiFi <--> AI["Google Gemini ou OpenAI"]
  end
```

Une fois la configuration enregistrée sur votre CoreS3, **vous pouvez débrancher votre ordinateur**. Votre assistant se connecte directement en Wi-Fi et dialogue de manière autonome avec le service IA choisi.

---

## Fonctionnalités principales

- **Accès direct depuis le navigateur** — Ouvrez la Web Edition dans Google Chrome ou Microsoft Edge, sans aucune installation logicielle.
- **Aucune programmation nécessaire** — Tout s'effectue via des écrans guidés et des phrases interactives.
- **Installation du firmware depuis le navigateur** — Installez, mettez à jour ou récupérez le firmware officiel du CoreS3 directement par USB grâce à Web Serial.
- **Connexion USB directe** — Reconnexion automatique après une première autorisation USB dans le navigateur.
- **Configuration guidée du Wi-Fi** — Recherche des réseaux 2,4 GHz ou saisie manuelle du nom du réseau, avec confirmation tactile sur l'écran du CoreS3.
- **Prise en charge de Google Gemini et OpenAI** — Configurez un ou deux services IA et basculez d'un fournisseur à l'autre à tout moment.
- **Personnalisation complète de l'assistant** — Choisissez le nom de l'assistant, le fournisseur IA, la voix, la langue de conversation, le volume du haut-parleur, le ton, le style des réponses et des instructions personnalisées.
- **Écoute et test des voix** — Testez les voix disponibles directement sur le haut-parleur de votre CoreS3 avant de choisir.
- **Sauvegarde automatique** — Les réglages sont enregistrés automatiquement sur le CoreS3 deux secondes après toute modification.
- **Gestion des profils** — Créez, chargez, exportez et importez vos profils d'assistants localement au format JSON (sans identifiants ni clés API).
- **Interface bilingue et langue synchronisée** — Basculez à tout moment entre **Français** et **English** ; la langue choisie est synchronisée entre VoiceKit Studio, l'assistant vocal et l'écran du CoreS3 (avec le firmware `v0.4.1`).
- **Fonctionnement autonome** — Débranchez le câble USB après configuration et utilisez votre CoreS3 librement en Wi-Fi.

---

## Matériel nécessaire

### Matériel et logiciels

- **1 × M5Stack CoreS3** (ESP32-S3)
- **1 × câble USB-C de données** (pas uniquement de charge)
- **1 × réseau Wi-Fi 2,4 GHz** avec accès Internet
- **1 × clé API Google Gemini ou OpenAI** (une seule clé suffit pour commencer)
- **Google Chrome** ou **Microsoft Edge** sur ordinateur (Windows 11 recommandé)

### Versions et compatibilité

| Composant | Version stable |
| --- | --- |
| **VoiceKit Studio** | `v0.7.0` (branche `develop/v0.7.0`, version stable `v0.6.1`) |
| **Firmware CoreS3** | `v0.5.0` (Application Engine ; `v0.4.1` reste compatible pour l'Assistant personnel) |
| **Bibliothèque VoiceKit** | `v0.6.7.2` |
| **Matériel** | M5Stack CoreS3 (ESP32-S3) |
| **Langues** | English / Français |

> **Remarque :** Le firmware CoreS3 **`v0.4.1`** est nécessaire pour bénéficier de l'affichage bilingue français / anglais sur l'écran du CoreS3. Le firmware `v0.4.0` reste compatible avec Studio `v0.6.1`, mais conserve son affichage en français.

---

## Démarrage rapide

Mettez en service votre assistant vocal en six étapes simples :

1. **Brancher le CoreS3** — Reliez votre M5Stack CoreS3 à votre ordinateur à l'aide d'un câble USB-C de données.
2. **Ouvrir VoiceKit Studio** — Ouvrez [VoiceKit Studio](https://calmtechnology-ch.github.io/VoiceKit-Studio/) dans Google Chrome ou Microsoft Edge, puis cliquez sur **Connecter mon CoreS3** et sélectionnez votre appareil dans la fenêtre du navigateur.
3. **Installer VoiceKit si nécessaire** — Si votre CoreS3 est neuf ou vierge, cliquez sur **Installer ou récupérer VoiceKit** pour installer le firmware directement depuis le navigateur.
4. **Configurer le Wi-Fi et la clé API** — Choisissez votre réseau Wi-Fi 2,4 GHz, sélectionnez **Google Gemini** ou **OpenAI**, collez votre clé API et cliquez sur **Vérifier et enregistrer** (confirmez sur l'écran du CoreS3 si demandé).
5. **Personnaliser et tester son assistant** — Cliquez sur **Essayer mon assistant**, personnalisez sa voix et son comportement, puis appuyez sur **🎙 PARLER** pour lancer une conversation vocale.
6. **Débrancher le PC et utiliser son assistant** — Débranchez le câble USB de votre ordinateur : votre CoreS3 fonctionne désormais de manière autonome.

![Configuration guidée de VoiceKit Studio](docs/images/fr/setup.png)

---

## Personnaliser son assistant

Une fois connecté, la vue **Mon assistant** permet d'ajuster chaque paramètre à l'aide de phrases interactives naturelles :

- **Nom** — Donnez à votre assistant le prénom ou le nom de votre choix.
- **Fournisseur IA et langue** — Passez de **Gemini** à **OpenAI** et choisissez la langue de conversation.
- **Voix et écoute en direct** — Sélectionnez une voix parmi celles du fournisseur actif et cliquez sur l'icône haut-parleur (**Écouter la voix**) pour l'entendre directement sur votre CoreS3.
- **Volume du haut-parleur** — Réglez le volume sonore du CoreS3 de 0 % à 100 %.
- **Personnalité et style des réponses** — Choisissez le ton général (amical, calme, neutre, professionnel, etc.) et la longueur des réponses (concis, équilibré ou détaillé).
- **Instructions personnalisées** — Décrivez en quelques phrases la manière dont votre assistant doit se comporter.

Toutes les modifications sont **enregistrées automatiquement** sur le CoreS3 après deux secondes. Le sélecteur **FR / EN** dans l'en-tête met à jour simultanément VoiceKit Studio, la langue de l'assistant et l'écran du CoreS3 (firmware `v0.4.1`).

![Personnalisation de l'assistant dans VoiceKit Studio](docs/images/fr/studio.png)

### Gérer son CoreS3 et ses profils

La vue **Mon CoreS3** rassemble sur une même page les connexions de l'appareil, les services IA configurés, vos profils d'assistants et les outils techniques (mises à jour, diagnostic et options de réinitialisation).

Vous pouvez enregistrer plusieurs profils d'assistants sur votre ordinateur (**Créer un assistant** / **Gérer mes assistants**) et les sauvegarder ou les transférer via **Exporter JSON** et **Importer JSON** — toujours sans clé API ni mot de passe Wi-Fi.

![Gestion du CoreS3 dans VoiceKit Studio](docs/images/fr/device.png)

---

## Fonctionnement autonome

Après la configuration, votre CoreS3 conserve ses réglages actifs, son réseau Wi-Fi et sa clé API dans sa mémoire interne.

- **Aucun ordinateur requis** — Débranchez le câble USB de votre PC et utilisez votre CoreS3 sur batterie ou sur n'importe quel adaptateur secteur USB-C.
- **Connexion Wi-Fi directe** — Le CoreS3 se connecte directement à votre réseau Wi-Fi 2,4 GHz et communique de lui-même avec Google Gemini ou OpenAI.
- **Modification à tout moment** — Rebranchez simplement le CoreS3 à votre ordinateur lorsque vous souhaitez changer de voix, charger un autre profil, modifier le Wi-Fi ou mettre à jour le firmware.

---

## Confidentialité et sécurité

VoiceKit Studio est conçu pour rester transparent et ne jamais stocker vos identifiants dans le navigateur ou sur un serveur distant :

- **Identifiants Wi-Fi et clés API** — Transmis directement de votre navigateur au CoreS3 par USB (Web Serial) et enregistrés uniquement dans la mémoire interne NVS du CoreS3. Ils ne sont jamais enregistrés dans le stockage du navigateur (`localStorage` / `sessionStorage`) ni envoyés au serveur hébergeant l'application.
- **Confirmation physique sur le CoreS3** — Les opérations sensibles par USB (modification du Wi-Fi, ajout ou suppression d'une clé API, effacement des identifiants) demandent une autorisation tactile sur l'écran du CoreS3.
- **Données transmises aux fournisseurs IA** — Lorsque vous parlez à votre assistant, l'audio est transmis directement par le CoreS3 en Wi-Fi au fournisseur IA que vous avez configuré (**Google Gemini** ou **OpenAI**), via votre propre compte API.
- **Connexion Internet et frais éventuels** — Une connexion Internet est nécessaire pour utiliser les services IA cloud. L'utilisation des API Google Gemini ou OpenAI peut engendrer des frais selon les tarifs en vigueur de votre fournisseur.
- **Aucun compte CalmTechnology** — Aucun compte, aucune connexion utilisateur, aucune télémétrie et aucun cookie de suivi ne sont requis.
- **Limites techniques réelles** — Sur ESP32-S3, la partition NVS standard n'est pas chiffrée matériellement par défaut, et un hébergeur statique (comme GitHub Pages) conserve les journaux d'accès HTTP usuels lors du chargement des fichiers de la page. Avant de prêter ou céder votre CoreS3, utilisez **Mon CoreS3 → Réinitialisation → Tout réinitialiser sur le CoreS3**.

Pour les détails techniques complets, consultez [docs/WEB_SECURITY.md](docs/WEB_SECURITY.md) et [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md).

---

## Éditions Web et locale

VoiceKit Studio est produit à partir du même code source en deux éditions :

| Aspect | Web Edition (`dist-web/`) | Local Edition (`server.js`) |
| --- | --- | --- |
| **Accès** | [calmtechnology-ch.github.io/VoiceKit-Studio](https://calmtechnology-ch.github.io/VoiceKit-Studio/) | `http://127.0.0.1:3000` (`start.bat` ou `npm start`) |
| **Installation** | Aucune (directement dans Chrome / Edge) | Nécessite Node.js 18+ |
| **Flashage firmware** | Intégré via Web Serial (`esptool-js`) | Intégré via Web Serial (`esptool-js`) |
| **Mises à jour** | Automatiques au rechargement de la page | Mise à jour locale manuelle |
| **Idéal pour** | Utilisateurs, makers, enseignement | Développeurs et usage local hors ligne |

> **Transfert de profils entre éditions :** Le navigateur isole le stockage local par adresse Web. Pour transférer vos profils personnalisés entre l'édition locale et l'édition Web, ouvrez **Mon CoreS3 → Gérer mes assistants** et utilisez **Exporter JSON** / **Importer JSON**.

---

## Installation et récupération

Vous pouvez installer, mettre à jour ou récupérer le firmware officiel VoiceKit directement depuis votre navigateur — sans Arduino IDE ni PlatformIO :

1. Cliquez sur **Installation & récupération** dans l'en-tête (ou **Installer ou récupérer VoiceKit** sur l'écran d'accueil).
2. VoiceKit Studio télécharge le paquet firmware générique officiel (sans aucun secret) et vérifie chaque binaire par empreinte **SHA-256** avant écriture.
3. Confirmez à l'écran pour écrire le firmware en USB via `esptool-js`. Les réglages compatibles et les identifiants sont conservés lors d'une mise à jour standard.

Si votre CoreS3 ne répond plus ou nécessite une récupération manuelle, passez en **mode téléchargement** :
1. Branchez le CoreS3 avec un câble USB-C de données.
2. Maintenez le bouton **Reset (RST)** sur le côté (près de la carte microSD) pendant environ **2 secondes**.
3. Relâchez dès que la **LED verte interne** s'allume (l'écran reste noir).
4. Relancez l'installation depuis VoiceKit Studio.

---

## Documentation

### Guides utilisateur

- [docs/WEB_EDITION.md](docs/WEB_EDITION.md) — Présentation de la Web Edition et compatibilité navigateur
- [docs/FIRST_SETUP.md](docs/FIRST_SETUP.md) — Guide de première utilisation et reconnexion USB intelligente
- [docs/WEB_SECURITY.md](docs/WEB_SECURITY.md) & [docs/CREDENTIALS_SECURITY.md](docs/CREDENTIALS_SECURITY.md) — Confidentialité, CSP et limites de sécurité
- [docs/CONFIG_SYNCHRONIZATION.md](docs/CONFIG_SYNCHRONIZATION.md) — Synchronisation de la configuration PC ↔ CoreS3
- [docs/CREATE_YOUR_FIRST_APPLICATION.md](docs/CREATE_YOUR_FIRST_APPLICATION.md) — Créer ou personnaliser un Quiz en JSON sans programmer
- [docs/QUICK_TEST_V070.md](docs/QUICK_TEST_V070.md) — Liste de vérification matérielle rapide (v0.7.0)
- [docs/QUICK_TEST_V060.md](docs/QUICK_TEST_V060.md) — Liste de vérification matérielle rapide (v0.6.0)

### Référence technique

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Architecture unifiée (Web Edition, Local Edition et firmware)
- [docs/APPLICATION_ENGINE.md](docs/APPLICATION_ENGINE.md) — Architecture du moteur d'applications embarqué (v0.7.0 / Firmware v0.5.0)
- [docs/APPLICATION_SCHEMA.md](docs/APPLICATION_SCHEMA.md) — Schéma JSON déclaratif versionné des applications
- [docs/APPLICATION_PROTOCOL.md](docs/APPLICATION_PROTOCOL.md) — Protocole USB NDJSON applicatif et transfert fragmenté
- [docs/APPLICATION_ENGINE_ANALYSIS.md](docs/APPLICATION_ENGINE_ANALYSIS.md) — Analyse technique préalable
- [docs/V070_IMPLEMENTATION_REPORT.md](docs/V070_IMPLEMENTATION_REPORT.md) — Rapport d'implémentation v0.7.0
- [docs/PROTOCOL.md](docs/PROTOCOL.md) — Protocole série USB NDJSON v1
- [docs/GENERIC_FIRMWARE.md](docs/GENERIC_FIRMWARE.md) & [docs/WEB_FLASHER.md](docs/WEB_FLASHER.md) — Firmware générique et flasheur navigateur
- [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md) — Génération statique, vérification et publication GitHub Pages
- [docs/TEST_PLAN.md](docs/TEST_PLAN.md) — Plan de tests automatisés et matériels
- [CHANGELOG.md](CHANGELOG.md) — Historique des versions

---

## Pour les développeurs

<details>
<summary><strong>Commandes de développement local, compilation et tests (Node.js 18+)</strong></summary>

```powershell
# Installer les dépendances
npm install

# Démarrer la Local Edition sur http://127.0.0.1:3000
npm start

# Exécuter les tests unitaires Node.js
npm test

# Exécuter les tests navigateur Local Edition (Playwright)
npm run test:e2e

# Compiler le paquet firmware CoreS3 générique (sans secrets)
npm run firmware:build:generic

# Générer la Web Edition statique dans dist-web/
npm run build:web

# Contrôler intégrité, SHA-256, CSP, zéro secret et zéro route /api/*
npm run verify:web

# Prévisualiser dist-web/ en local sous le chemin GitHub Pages
npm run preview:web -- --base-path /VoiceKit-Studio --port 4173

# Exécuter les tests navigateur Playwright sur dist-web/
npm run test:web
```

Le déploiement GitHub Pages est configuré par déclenchement manuel (`workflow_dispatch`) dans `.github/workflows/deploy-web.yml`. Voir [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md) et [docs/V060_IMPLEMENTATION_REPORT.md](docs/V060_IMPLEMENTATION_REPORT.md) pour plus de détails.

</details>

---

## Projets associés

- **[VoiceKit](https://github.com/calmtechnology-ch/VoiceKit)** — Bibliothèque vocale C++17 / Arduino pour M5Stack CoreS3 (`v0.6.7.2`) utilisée par le firmware VoiceKit Studio.
- **[CalmTechnology](https://github.com/calmtechnology-ch)** — Projets open hardware et technologie calme pour appareils embarqués.

---

## Licence

Ce projet est distribué sous **licence MIT**.

---

## Auteur

Développé par **[CalmTechnology](https://github.com/calmtechnology-ch)**.
