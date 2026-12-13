# Firmware générique distribuable — Documentation développeur (v0.4.0)

---

## 1. Architecture de l'environnement `m5stack-cores3-generic`

Dans `firmware/platformio.ini`, deux environnements coexistent :
- **`m5stack-cores3-generic`** (par défaut) : firmware générique sans secrets compilés, avec `-DVOICEKIT_GENERIC_FIRMWARE=1` et `-Iinclude-generic` placé **avant** `-Iinclude`.
- **`m5stack-cores3`** (développeur) : environnement personnel optionnel pouvant utiliser `firmware/include/secrets.h` local.

### Exclusion garantie de `secrets.h`

La bibliothèque `VoiceKit` (`core/VoiceHubConfig.h`) comporte un `#if __has_include("Secrets.h")`. Pour garantir qu'un `firmware/include/secrets.h` présent sur le poste du développeur ne soit **jamais** inclus dans le build générique (y compris sous Windows où le système de fichiers est insensible à la casse), le dossier `firmware/include-generic/` contient un fichier `secrets.h` vide (`#pragma once`) prioritaire dans le chemin d'inclusion.

---

## 2. Génération du paquet générique

```bash
npm run firmware:build:generic
```

Ce script (`tools/build-generic-firmware.mjs`) exécute :
1. La compilation PlatformIO de `m5stack-cores3-generic`.
2. Un **contrôle binaire anti-fuite** vérifiant qu'aucun secret défini dans `secrets.h` (s'il existe localement) ni aucun texte fictif de `secrets.example.h` n'apparaît dans `firmware.bin`.
3. L'extraction des 4 images réelles (`bootloader.bin @ 0x0000`, `partitions.bin @ 0x8000`, `boot_app0.bin @ 0xe000`, `firmware.bin @ 0x10000`) via `pio project metadata`.
4. Le calcul des tailles exactes et empreintes SHA-256.
5. La validation structurelle et mémoire (protection NVS `0x9000..0xe000`).
6. L'écriture dans `firmware-packages/generic/voicekit-studio-v0.4.0-generic/` et la mise à jour de `firmware-packages/generic/latest.json`.

### Séparation physique

| Dossier | Contenu | Servi par `server.js` |
| :--- | :--- | :--- |
| `firmware-packages/generic/` | Paquets génériques validés (`containsSecrets: false`) | Oui (`/api/firmware/catalog`, `/firmware/generic/*`) |
| `firmware-packages/local/` | Paquets personnels locaux (`secrets.h`) | **Jamais** |
| `firmware/.pio/` | Artefacts temporaires PlatformIO | **Jamais** |

---

## 3. Mesures de compilation réelles (v0.4.0)

Compilé avec PlatformIO Core `6.2.0` (`espressif32@6.9.0`, `VoiceKit v0.6.7.2`) :
- **RAM statique** : `85 832 o / 327 680 o` (**26,2 %**)
- **Flash (partition app)** : `1 814 733 o / 6 553 600 o` (**27,7 %**)
- **Contrôle anti-fuite binaire** : **PASS** (aucun secret personnel ni placeholder dans `firmware.bin`).
