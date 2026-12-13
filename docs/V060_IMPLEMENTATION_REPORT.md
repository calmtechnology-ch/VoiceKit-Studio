# Rapport d'implémentation — VoiceKit Studio v0.6.0 (Web Edition)

**Date** : 2026-12-13  
**Organisation** : CalmTechnology  
**Version** : `v0.6.0` (depuis `v0.5.2`)  
**Firmware cible** : `v0.4.0` (`VoiceKit v0.6.7.2`, inchangé)

---

## 1. Synthèse

VoiceKit Studio `v0.6.0` introduit une **Web Edition statique autonome** (`dist-web/`) générée à partir du même code source que l'édition locale historique (`server.js`). L'utilisateur final peut ouvrir l'application depuis une adresse HTTPS dans Google Chrome ou Microsoft Edge, connecter son M5Stack CoreS3 en USB, installer le firmware générique sans secrets si nécessaire, configurer le Wi-Fi et son service IA, personnaliser son assistant et l'utiliser en autonomie — sans installer Node.js, Python, PlatformIO ni Arduino IDE.

---

## 2. Dépendances à `server.js` identifiées et rendues compatibles statique

L'audit complet de `public/` a identifié 5 points de couplage au serveur Node.js local :

| Fichier | Dépendance v0.5.2 | Adaptation v0.6.0 (`resourceResolver.js`) |
| --- | --- | --- |
| `public/js/profiles.js` | `fetch('/api/profiles')` | Résolu via `runtimeConfig.profilesCatalogUrl` (`data/profiles.json` en Web Edition, `api/profiles` en Local Edition) |
| `public/js/firmware/firmwareReleaseManager.js` | `fetch('/api/firmware/catalog')`, baseUrl `/firmware/...`, appel externe `api.github.com` | Résolu via `runtimeConfig.firmwareCatalogUrl` (`data/firmware-catalog.json` en Web), `resolveFirmwareFileUrl()` relatif, `enableRemoteGithub = false` en Web (même origine HTTPS, zéro dépendance externe) |
| `public/js/firmware/firmwareManager.js` | `fetch('/api/firmware/official')`, `/firmware/official/...` | Résolu via `runtimeConfig.officialFirmwareUrl` et `resolveFirmwareFileUrl()` |
| `public/js/firmware/firmwareFlasher.js` | `import('/vendor/esptool-js/bundle.js')` | Résolu relativement à l'application via `runtimeConfig.esptoolBundleUrl` (`vendor/esptool-js/bundle.js`) |
| `public/index.html` | Favicon inline `data:image/svg+xml`, absence de marqueur d'édition / CSP | `public/favicon.svg`, `<meta name="voicekit-runtime" content="local|web">`, CSP statique générée dans `dist-web/index.html` |

La distinction Local Edition vs Web Edition repose sur `<meta name="voicekit-runtime" content="local|web">` (jamais sur le nom de domaine) et tous les chemins sont résolus via `new URL(..., document.baseURI)` dans `public/js/platform/resourceResolver.js`.

---

## 3. Composants réutilisés intégralement

- **Bibliothèque VoiceKit (`v0.6.7.2`)** : non modifiée.
- **Firmware CoreS3 (`v0.4.0`)** : non modifié ; aucun changement de protocole USB NDJSON v1, d'audio, de NVS ni d'autorisation physique.
- **Connexion USB intelligente (`v0.5.2`)** : `autoConnectManager.js`, `knownDevicesStore.js`, `devicePickerDialog.js`, `serialClient.js`, `serialPortCoordinator.js` intégralement préservés.
- **Flasheur Web (`v0.3.0` / `v0.4.0`)** : `firmwareFlasher.js`, `firmwareManifest.js`, `firmwareValidator.js`, `firmwareDialog.js`, `esptool-js v0.7.1` (Apache-2.0) réutilisés sans réécriture.
- **Interface utilisateur (`v0.5.1` / `v0.5.2`)** : fond sombre, accents jaune-vert, phrases interactives, **Mon assistant** / **Mon CoreS3**, bouton **PARLER**, sauvegarde automatique conservés à l'identique. Ajouts minimaux : détection `window.isSecureContext` + Web Serial (`browserCapabilities.js`), pied de page d'édition et fenêtres informatives *Confidentialité* et *Aide connexion USB* (`infoDialog.js`).

---

## 4. Modifications nécessaires au firmware

**Aucune.** Le firmware générique `v0.4.0` déjà validé sur matériel réel est directement compatible avec la Web Edition `v0.6.0`.

---

## 5. Disponibilité réelle du paquet générique et taille de `dist-web/`

- **Paquet générique utilisé** : `firmware-packages/generic/voicekit-studio-v0.4.0-generic/` (`containsSecrets: false`, `category: generic`, 4 fichiers binaires : `bootloader.bin`, `partitions.bin`, `boot_app0.bin`, `firmware.bin`, adresses et SHA-256 vérifiés).
- **Taille de la distribution `dist-web/`** : **61 fichiers, 2,68 Mo (2 812 587 octets)** incluant l'application Web complète, les 6 profils JSON, le firmware générique v0.4.0 complet et `esptool-js v0.7.1` + licence Apache-2.0.
- **Build reproductible** : `buildId` déterministe calculé par empreinte SHA-256 des entrées (`0.6.0-075c2be1`).

---

## 6. Résultats des tests réellement exécutés

| Suite | Commande | Résultat |
| --- | --- | --- |
| Tests unitaires Node.js | `npm test` | **75 / 75 PASS** (70 historiques + 5 nouveaux tests v0.6.0) |
| Build statique Web Edition | `npm run build:web` | **PASS** (61 fichiers, 2,68 Mo, reproductible) |
| Vérification statique | `npm run verify:web` | **PASS** (fichiers requis, CSP, profils, SHA-256 firmware, zéro secret, zéro `/api/` ou `localhost`) |
| Tests navigateur Web Edition (`dist-web/` uniquement, `/VoiceKit-Studio/`, sans `server.js`) | `npm run test:web` | **9 / 9 PASS** (`WEB-A` à `WEB-I` et `WEB-K`, captures `1366×768` et `1920×1080`) |
| Tests navigateur Local Edition (non-régression `server.js`) | `npm run test:e2e` | **25 / 25 PASS** (`studio-v0501`, `studio-v051`, `studio-v052`) |

### Captures d'écran produites (`tests/e2e-web/screenshots/`)
- `web-home-1366.png`, `web-home-1920.png`
- `web-privacy-1366.png`
- `web-install-1366.png`
- `web-setup-1366.png`
- `web-assistant-1366.png`, `web-assistant-1920.png`
- `web-conversation-1366.png`
- `web-cores3-1366.png`, `web-cores3-1920.png`

---

## 7. Limites de sécurité documentées

Voir [docs/WEB_SECURITY.md](WEB_SECURITY.md) :
- Les empreintes SHA-256 garantissent l'intégrité contre la corruption mais ne constituent pas une signature cryptographique d'authenticité indépendante tant que manifeste et binaires proviennent de la même origine.
- L'hébergeur statique (ex. GitHub Pages) reçoit les requêtes HTTP techniques usuelles lors du chargement de la page (sans aucun secret Wi-Fi, clé API ni conversation).
- Aucun Service Worker / mode hors ligne en v0.6.0.

---

## 8. Validations matérielles restantes et publication GitHub Pages

1. **Avant publication** : exécuter le scénario unique **`QUICK-01`** dans [docs/QUICK_TEST_V060.md](QUICK_TEST_V060.md) via `npm run preview:web -- --base-path /VoiceKit-Studio --port 4173` avec un CoreS3 déjà configuré (sans reflashage).
2. **Publication (opération distincte)** :
   - Vérifier que GitHub Pages est configuré sur **GitHub Actions** dans les paramètres du dépôt `calmtechnology-ch/VoiceKit-Studio`.
   - Déclencher manuellement le workflow **`.github/workflows/deploy-web.yml`** (`workflow_dispatch`).
   - Vérifier l'adresse publique `https://calmtechnology-ch.github.io/VoiceKit-Studio/` et effectuer la validation d'installation HTTPS sur un CoreS3 vierge (`PUB-01` / `PUB-02`).
