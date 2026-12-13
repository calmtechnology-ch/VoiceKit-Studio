# Analyse de migration — VoiceKit-Studio v0.2.0.1 → v0.3.0

**Date** : 2026-12-13  
**Version actuelle** : `v0.2.0.1`  
**Version cible** : `v0.3.0` — *Unified Studio & Web Flasher*  
**Firmware CoreS3 actuel** : `v0.1.0.2` / `VoiceKit v0.6.7.2`  
**Tests de référence initiaux** : `23 / 23 PASS` (`npm test`)

---

## 1. Matrice de correspondance Mode Expert → Interface unique (v0.3.0)

Avant toute suppression de l'ancien mode Expert (`#expert-shell`, `public/js/ui.js`, `public/css/style.css`), toutes les fonctionnalités existantes ont été recensées afin de garantir zéro perte fonctionnelle.

| Rubrique Expert (v0.2.0.1) | Fonctionnalité | Équivalent actuel en Mode Simple | Statut & Migration v0.3.0 |
| :--- | :--- | :--- | :--- |
| **En-tête / Barre supérieure** | Bouton Connecter / Déconnecter | En-tête `#simple-btn-connect` | **Conservé** dans le nouvel en-tête compact |
| **En-tête / Barre supérieure** | Indicateur USB & Wi-Fi (RSSI) | Pastilles `CoreS3` & `Wi-Fi` (RSSI en infobulle) | **Conservé** + ajout bouton `⚡ Firmware` |
| **En-tête / Barre supérieure** | Sélecteur `Simple / Expert` | `#mode-btn-simple` / `#mode-btn-expert` | **Supprimé** (interface unique) |
| **En-tête / Barre supérieure** | Bouton `Essayer` (`#btn-try`, `#simple-btn-try`) | `#simple-btn-try` | **Supprimé** (remplacé par application auto RAM) |
| **En-tête / Barre supérieure** | Boutons `Enregistrer` et `Restaurer` | `#simple-btn-save`, `#simple-btn-restore` | **Conservés** dans le panneau CoreS3 en direct |
| **Tableau de bord** | Résumé configuration active & relire depuis CoreS3 | Onglet `Connexion` → `Actualiser` + `Informations techniques` | **Conservé** |
| **Tableau de bord** | État Wi-Fi et disponibilité des clés API (booléens) | Onglet `Connexion` (phrase + `Informations techniques`) | **Conservé** |
| **Intelligence artificielle** | Choix Gemini / OpenAI + modèles + état session | Onglet `Conversation` + `Connexion` (`Informations techniques`) | **Conservé** + application auto groupée |
| **Voix et langue** | Langue, voix avec filtre de genre, écoute réelle (`voicePreview.js`) | Onglet `Conversation` et `Audio` | **Conservé** + application auto |
| **Voix et langue** | Style d'élocution et accent souhaité | Onglet `Conversation` → `Style et accent` | **Conservé** |
| **Voix et langue** | Phrase de test personnalisable | Onglet `Audio` | **Conservé** |
| **Personnalité** | Nom de l'assistant (`assistantName`) et rôle (`role`) | Non éditables directement en v0.2.0.1 | **À migrer** dans `Personnalité` (section dépliable `Identité de l'assistant` + création de profil) |
| **Personnalité** | Ton, longueur des réponses, instructions système | Onglet `Personnalité` | **Conservé & amélioré** (bloc compact 3 lignes + bouton `Modifier`) |
| **Personnalité** | Aperçu des instructions finales effectives | Onglet `Personnalité` & `Avancé` | **Conservé** dans `Avancé` → `Instructions système` |
| **Audio** | Volume (0–100 %), Muet, bip matériel (`test_tone`), écoute voix | Onglet `Audio` | **Conservé** + application auto après validation/curseur |
| **Audio** | Niveau micro temps réel (RMS + alerte saturation) | Non affiché dans `Écoute`/`Avancé` en v0.2.0.1 | **À migrer** dans `Écoute` → `Réglages détaillés` et `Avancé` → `Diagnostics` |
| **Audio** | 6 seuils VAD microphone + `Valeurs recommandées VoiceKit` | Onglet `Écoute` → `Réglages détaillés` & `Avancé` | **Conservé** |
| **Interaction** | Mode Push-to-Talk, bouton contextuel unique, priorité STOP | Panneau `CoreS3 en direct` + onglet `Écoute` | **Conservé** |
| **Profils** | Charger les 6 profils JSON préconfigurés | Onglet `Personnalité` (menu profil) | **Conservé & enrichi** |
| **Profils** | Créer un profil personnalisé depuis la config actuelle | Absent en Mode Simple v0.2.0.1 | **À migrer** : `[ + Créer un profil ]` dans le menu Personnalité + gestion complète |
| **Profils** | Modifier, Dupliquer, Renommer, Supprimer un profil personnalisé | Absent en Mode Simple v0.2.0.1 | **À migrer** dans `Personnalité` (section `Gérer mes profils`) et `Avancé` |
| **Profils** | Importer / Exporter un profil JSON (sans secrets) | Onglet `Avancé` → `Import, export et restauration` | **Conservé** et accessible aussi depuis la gestion des profils |
| **Diagnostics** | Métriques temps réel (RAM, DMA, PSRAM, tâches, latence, reconnexions, erreurs, `avgVoiceUpdateUs`) | Onglet `Avancé` → `Diagnostics` & `Mémoire` | **Enrichi** : ajout `avgVoiceUpdateUs`, `reconnectCount`, `errorCount`, `lastError` et durées de commandes USB |
| **Diagnostics** | Copier le diagnostic dans le presse-papiers | Absent en Mode Simple v0.2.0.1 | **À migrer** dans `Avancé` → `Diagnostics` |
| **Diagnostics** | Filtrer les journaux (`Tous`, `Erreurs`, `Avert.`) + `Effacer` | Liste non filtrable en v0.2.0.1 | **À migrer** dans `Avancé` → `Journaux` |
| **Diagnostics** | Réinitialiser aux valeurs par défaut (`reset_defaults`) | Absent en Mode Simple v0.2.0.1 | **À exposer** dans `Avancé` → `Import, export et restauration` |

---

## 2. Dépendances aux anciennes structures DOM à nettoyer

Les éléments et modules suivants appartiennent exclusivement au mode Expert ou au bouton `Essayer` et doivent être supprimés proprement :

- **`public/index.html`** :
  - `#expert-shell` (lignes 89–235), incluant `.sidebar`, `#nav-menu`, `#view-container`, `#btn-try`, `#btn-save`, `#btn-restore`, `#btn-connect`, `#cs3-main-btn`, `#alert-banner`, `#live-events-list`.
  - `#mode-btn-simple`, `#mode-btn-expert`, `.vk-mode-switch`.
  - `#simple-btn-try` (bouton Essayer).
  - Référence `<link rel="stylesheet" href="css/style.css" />`.
- **`public/js/ui.js`** : rendu HTML exclusivement destiné au mode Expert (supprimé après migration des fonctions manquantes).
- **`public/css/style.css`** : feuilles de style exclusivement destinées au mode Expert (supprimé ; `simple-mode.css` devient la feuille de style principale, complétée par `public/css/firmware.css`).
- **`public/js/app.js`** :
  - `UI_MODE_STORAGE_KEY`, `loadSavedUiMode`, `saveUiMode`, `applyUiModeDom`, `setUiMode`.
  - Listeners sur `#mode-btn-*`, `#expert-btn-*`, `#nav-menu`, `#btn-*`, `#cs3-main-btn`, `#btn-clear-mini-log`, `#view-container`, `#simple-btn-try`.
- **`public/js/simple/sentenceDefinitions.js`** & **`simpleView.js`** :
  - Action `switch-expert` et bouton « Ouvrir le mode Expert » dans l'onglet `Avancé`.
  - Références textuelles au mode Expert et au bouton « Essayer » dans les aides et messages.

**Modules réutilisables strictement conservés** :
- `public/js/configuration.js`
- `public/js/serialClient.js`
- `public/js/profiles.js`
- `public/js/diagnostics.js`
- `public/js/voicePreview.js`
- `public/js/simple/*` (moteur de phrases interactives)

---

## 3. Diagnostic précis du timeout `apply_config`

### Symptôme observé
Lors d'un changement de fournisseur (ex. Gemini ↔ OpenAI) ou de profil vocal, l'utilisateur reçoit :
1. `« Délai dépassé pour la commande apply_config. »`
2. Puis le badge passe en `« Synchronisation nécessaire »` (`syncUncertain = true`), bloquant la lisibilité de l'état réel.

### Analyse de la chaîne complète (Navigateur ↔ Firmware)

1. **Côté Firmware (`firmware/src/SerialProtocol.cpp` & `VoiceController.cpp`)** :
   - `SerialProtocol::processLine()` appelle `voiceController_->applyConfig(...)` **avant** d'envoyer `sendOk(id, "apply_config", ...)`.
   - Lorsque le fournisseur, la voix, la langue, le style, le ton ou l'accent change, `VoiceController::applyConfig()` appelle `voice_.applyVoiceProfile(targetProfile, isWifiConnected())`.
   - Dans `VoiceKit v0.6.7.2` (`VoxCoreVoice.cpp` lignes 1539–1557), `applyVoiceProfile()` exécute **de manière synchrone** :
     - `_session.deactivate()` (fermeture TCP/TLS WebSocket en cours),
     - `bindProviderForConfig()`,
     - `_session.activate()` (résolution DNS + connexion TCP + handshake mbedTLS + upgrade WebSocket vers Gemini Live ou OpenAI Realtime).
   - Sur ESP32-S3, cette séquence réseau synchrone peut facilement durer **4 à 10 secondes** (le timeout interne du firmware est lui-même fixé à `kReconnectTimeoutMs = 15000 ms`).
   - La réponse `{"v":1,"id":N,"ok":true,"cmd":"apply_config",...}` n'est donc émise qu'après le retour de `_session.activate()`.

2. **Côté Navigateur (`public/js/serialClient.js` & `public/js/app.js`)** :
   - `serialClient.js` utilisait un délai fixe unique `defaultTimeoutMs = 4000 ms` pour `apply_config`.
   - Dès que la reconnexion TLS/WebSocket dépassait 4 s, `serialClient.js` expirait la requête, supprimait `id` de `pendingRequests`, et rejetait la promesse.
   - Lorsque la réponse réelle du CoreS3 arrivait 1 à 2 s plus tard, elle était **silencieusement ignorée** car `id` n'était plus dans `pendingRequests`.
   - De plus, `app.js` n'effectuait **aucune réconciliation** (`get_status` + `get_config`) après un timeout et laissait `syncUncertain = true`.
   - Enfin, des commandes concurrentes (ex. curseur volume debounced + changement de fournisseur, ou modification pendant une lecture vocale) pouvaient s'empiler dans la file `sendChain` et provoquer des refus `BUSY` ou des décalages d'état.

### Solution retenue en v0.3.0 (sans reflashage obligatoire du firmware)

1. **Client série instrumenté (`public/js/serialClient.js`)** :
   - Délais adaptés par nature de commande (sans augmentation arbitraire globale) : commandes rapides (`get_status`, `get_config`, `hello`, `get_capabilities`) = `4000 ms` ; `apply_config` léger (volume/micro) = `5000 ms` ; `apply_config` avec reconnexion IA (fournisseur/voix/langue/style/ton/accent) = `16000 ms` (aligné sur `kReconnectTimeoutMs = 15000 ms` du firmware) ; `save_config` = `16000 ms`.
   - Suivi des réponses tardives (détection et notification `onLateResponse`) au lieu de les ignorer silencieusement.
   - Mesure de durée réelle (en ms) de chaque commande transmise aux diagnostics (`onCommandMetric`).
   - Support de libération propre du port série pour partage exclusif avec le flasheur Web (`serialPortCoordinator.js`).

2. **Contrôleur centralisé (`public/js/configSyncController.js`)** :
   - File unique d'application automatique : **une seule opération `apply_config` en vol à la fois**.
   - Validation locale préalable, regroupement (coalescing) des modifications successives et debounce configurable.
   - Détection des modifications identiques (aucun envoi inutile si `draftConfig == appliedConfig`).
   - Cycle d'état explicite : `sent` → `accepted` → `applying` → `applied` / `rejected` / `response_lost` / `disconnected`.
   - Diffère les modifications incompatibles pendant une interaction vocale active (`LISTENING`, `PROCESSING`, `SPEAKING`) jusqu'au retour à `READY`.
   - **Récupération contrôlée après timeout** :
     1. Conserve intégralement `draftConfig` (aucun écrasement silencieux).
     2. Vérifie l'état de la connexion USB.
     3. Interroge `get_status` puis `get_config` (une seule passe bornée, jamais de boucle infinie).
     4. Compare la configuration active retournée avec la configuration souhaitée : si elles correspondent, rétablit l'état synchronisé ; sinon, affiche l'erreur et propose un bouton contextuel **« Réessayer »**.

> **Impact firmware** : Aucun changement du code C++ n'est indispensable pour corriger ce comportement. Le firmware reste en `v0.1.0.2` (`VoiceKit v0.6.7.2`), sans reflashage imposé pour profiter de la v0.3.0.

---

## 4. Contraintes de flashage du M5Stack CoreS3 (Web Serial + `esptool-js`)

### Paramètres matériels vérifiés (`firmware/platformio.ini` & `pio project metadata`)
- **Carte** : `m5stack-cores3` (M5Stack CoreS3, ESP32-S3, 16 Mo Flash, 8 Mo PSRAM)
- **Environnement PlatformIO** : `m5stack-cores3` (`platform = espressif32@6.9.0`, `framework = arduino`)
- **Mode / Fréquence Flash** : `dio`, `80 MHz` (`80m`), taille `16MB`
- **Table de partitions** : `default_16MB.csv`
- **Images et adresses réelles extraites de PlatformIO** :
  - `0x0000` : `bootloader.bin` (~14 Ko)
  - `0x8000` : `partitions.bin` (3 Ko)
  - `0xe000` : `boot_app0.bin` (8 Ko, données OTA initiales)
  - `0x10000` : `firmware.bin` (~1,76 Mo, partition `app0`)

### Préservation de la NVS (Installation complète vs Mise à jour)
- La table `default_16MB.csv` place la partition `nvs` à `0x9000` (taille `0x5000`, soit 20 Ko, entre `partitions.bin` à `0x8000` et `otadata` à `0xe000`).
- **Mise à jour (`update`)** : écrit uniquement `firmware.bin` à `0x10000` (et éventuellement `boot_app0.bin` à `0xe000` si requis), **sans effacer la flash** et **sans toucher à la zone `0x9000..0xdfff`**, préservant ainsi la NVS (`Preferences` namespace `vkstudio`) lorsque la table de partitions est compatible.
- **Installation complète (`full`)** : écrit `bootloader.bin` (`0x0000`), `partitions.bin` (`0x8000`), `boot_app0.bin` (`0xe000`) et `firmware.bin` (`0x10000`) sans `eraseAll` automatique, avec avertissement explicite si la préservation des réglages ne peut être garantie.

### Procédure officielle M5Stack CoreS3 de passage manuel en mode téléchargement
Vérifiée dans la documentation officielle M5Stack CoreS3 :
1. Brancher le CoreS3 au PC avec un câble USB-C de données.
2. Maintenir enfoncé le bouton **Reset (RST)** (sur le côté, près de l'emplacement microSD) pendant environ **2 secondes** jusqu'à ce que la **LED verte interne s'allume**.
3. Relâcher immédiatement le bouton : la LED verte s'éteint et l'écran reste noir (mode téléchargement actif).

### Bibliothèque de flashage Web
- **`esptool-js`** (bibliothèque officielle Espressif, licence Apache-2.0) installée localement via `npm` et servie depuis `server.js` (zéro CDN).
- Chargement différé (lazy import) uniquement lorsque l'utilisateur ouvre la fenêtre **⚡ Firmware**.
- Partage exclusif du port série orchestré par `public/js/firmware/serialPortCoordinator.js`.

---

## 5. Contraintes liées aux secrets compilés

- Dans le firmware actuel (`firmware/src/main.cpp`), `WIFI_SSID`, `WIFI_PASSWORD`, `GEMINI_API_KEY` et `OPENAI_API_KEY` sont compilés depuis `firmware/include/secrets.h`.
- Tout binaire compilé localement avec `secrets.h` est un **firmware personnel** contenant ces identifiants en clair dans la section `.rodata` de `firmware.bin`.
- **Règles impératives appliquées en v0.3.0** :
  1. `tools/build-firmware-package.mjs` génère les paquets locaux dans `firmware-packages/local/` (exclu de Git via `.gitignore`) et **jamais** dans `public/`.
  2. Le manifeste indique explicitement `containsSecrets: true` et `category: "personal"` lorsque `secrets.h` est utilisé (et `category: "distribution"` uniquement si compilé sans secrets réels, avec avertissement qu'il n'est pas immédiatement autonome sans mécanisme de provisioning).
  3. Aucun binaire `.bin` ni paquet personnel n'est committé ni servi automatiquement comme firmware public.
  4. Le fichier `firmware/include/secrets.h` personnel n'est jamais modifié ni lu/journalisé dans son contenu.
