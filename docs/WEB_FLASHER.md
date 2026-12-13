# Flasheur Web — VoiceKit Studio v0.3.0

## 1. Objectif

Le flasheur Web intégré à **VoiceKit Studio v0.3.0** permet d'installer ou de mettre à jour le firmware d'un **M5Stack CoreS3 (ESP32-S3)** directement depuis **Google Chrome** ou **Microsoft Edge** sur **Windows 11** (`http://127.0.0.1:3000`), sans nécessiter Python, Arduino IDE ni PlatformIO lorsqu'un paquet de firmware compatible a déjà été préparé.

---

## 2. Architecture technique

- **Bibliothèque officielle** : `esptool-js@0.7.1` (Espressif, licence Apache-2.0), installée localement via `npm` et servie par `server.js` sur `/vendor/esptool-js/bundle.js` (**aucun CDN**).
- **Chargement différé (lazy)** : `firmwareDialog.js` et `esptool-js` ne sont chargés qu'au clic sur le bouton **⚡ Firmware** dans l'en-tête.
- **Modules (`public/js/firmware/`)** :
  - `serialPortCoordinator.js` : verrouillage exclusif du port USB entre le protocole NDJSON et le flasheur.
  - `firmwareManifest.js` : schéma de manifeste v1, conversion d'offsets, sélection des fichiers par mode (`update` / `full`).
  - `firmwareValidator.js` : validation de structure, contrôle des plages mémoire (bornes 16 Mo, absence de chevauchement, protection de la zone NVS `0x9000..0xe000`), vérification des tailles et empreintes **SHA-256** via Web Crypto API, et compatibilité du processeur (`ESP32-S3`).
  - `firmwareManager.js` : chargement d'un paquet local (dossier ou sélection multiple) et vérification de `/api/firmware/official` sans jamais inventer de firmware officiel fictif.
  - `firmwareFlasher.js` : wrapper `ESPLoader` / `Transport`, progression réelle 0–100 % en octets écrits, vérification MD5 réelle côté flash et traduction des erreurs en français.
  - `firmwareDialog.js` + `public/css/firmware.css` : fenêtre guidée en 6 étapes.

---

## 3. Partage exclusif du port USB

Avant toute opération de flashage :
1. Toute interaction vocale active est interrompue (`STOP`).
2. Les synchronisations automatiques en attente sont annulées.
3. Les commandes NDJSON en cours sont terminées/annulées et la boucle de lecture est arrêtée.
4. Les verrous `reader` et `writer` sont libérés et le port série est fermé proprement.
5. Le verrou exclusif `flashing` bloque toute commande VoiceKit concurrente et empêche un second flashage simultané.

En fin d'opération (succès ou erreur), le bloc `finally` libère systématiquement le transport `esptool-js` et rend la main à VoiceKit Studio.

---

## 4. Modes d'installation et préservation NVS

| Mode | Fichiers écrits | Effet sur la NVS (`0x9000..0xdfff`) | Usage |
| :--- | :--- | :--- | :--- |
| **Mise à jour (`update`)** | `firmware.bin` (`0x10000`) uniquement | **Préservée** (`eraseAll: false`, aucune écriture sur `0x9000..0xdfff`) | CoreS3 déjà équipé d'un firmware VoiceKit-Studio compatible |
| **Installation complète (`full`)** | `bootloader.bin` (`0x0000`), `partitions.bin` (`0x8000`), `boot_app0.bin` (`0xe000`), `firmware.bin` (`0x10000`) | Conservation **non garantie** (signalée avant confirmation) | CoreS3 vierge ou réinstallation complète confirmée |

Aucune option d'effacement complet automatique (`eraseAll: true`) n'est utilisée.

---

## 5. Passage manuel en mode téléchargement (M5Stack CoreS3)

Si le chargeur de démarrage ne répond pas automatiquement, appliquer la procédure officielle M5Stack CoreS3 :
1. Brancher le CoreS3 au PC avec un câble USB-C de données.
2. Maintenir enfoncé le bouton **Reset (RST)** (sur le côté, près du lecteur microSD) pendant environ **2 secondes**.
3. Dès que la **LED verte interne s'allume**, relâcher immédiatement le bouton.
4. La LED verte s'éteint et l'écran reste noir : le CoreS3 est en mode téléchargement.


---

## Évolutions v0.4.0 — Fenêtre Firmware simplifiée & Catalogue

- La vue principale de **⚡ Firmware** affiche uniquement l'un des 5 états réels : **À jour**, **Mise à jour disponible**, **Première installation**, **Version inconnue** ou **Firmware indisponible**.
- Le paquet générique validé (`firmware-packages/generic/`) est détecté automatiquement sans sélection manuelle de fichiers.
- Une vérification facultative des GitHub Releases officielles (`calmtechnology-ch/VoiceKit-Studio`, sans jeton personnel) complète le catalogue local sans jamais fabriquer de release fictive.
- Le passage depuis `v0.1.0.2` prévient explicitement que les réglages compatibles sont conservés et que les identifiants devront être saisis dans l'assistant après redémarrage.
- La sélection manuelle de dossier/fichiers, les adresses Flash, les empreintes SHA-256 et le journal technique restent disponibles dans **Options avancées**.
