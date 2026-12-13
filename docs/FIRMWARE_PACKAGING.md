# Préparation des paquets de firmware — VoiceKit Studio v0.3.0

## 1. Commande développeur

Pour compiler le firmware CoreS3 et préparer un paquet vérifié prêt pour le flasheur Web :

```powershell
npm run firmware:build
```

Pour empaqueter un build PlatformIO déjà compilé sans relancer la compilation :

```powershell
npm run firmware:build -- --skip-build
```

---

## 2. Fonctionnement de `tools/build-firmware-package.mjs`

1. Lance `pio run -d firmware` (environnement `m5stack-cores3`).
2. Interroge `pio project metadata -d firmware --json-output` afin d'extraire les images binaires et les adresses de flashage **réellement utilisées par PlatformIO** (aucun offset générique codé en dur) :
   - `0x0000` : `bootloader.bin`
   - `0x8000` : `partitions.bin`
   - `0xe000` : `boot_app0.bin`
   - `0x10000` : `firmware.bin`
3. Lit les versions réelles dans `firmware/include/Version.h` et les paramètres Flash dans `firmware/platformio.ini` (`dio`, `80m`, `16MB`, `default_16MB.csv`).
4. Calcule les tailles exactes et empreintes **SHA-256** de chaque fichier binaire.
5. Vérifie la cohérence complète du manifeste et des plages mémoire via `validateManifestStructure()`.
6. Génère le paquet dans `firmware-packages/local/voicekit-studio-v<version>-<categorie>/`.

---

## 3. Sécurité des secrets (`secrets.h`)

- **Firmware personnel (`category: "personal"`, `containsSecrets: true`)** :
  - Compilé avec `firmware/include/secrets.h` présent sur le poste du développeur.
  - Contient les identifiants Wi-Fi et clés API dans le binaire.
  - Généré **exclusivement** dans `firmware-packages/local/` (exclu de Git par `.gitignore`, jamais copié dans `public/`, jamais exposé par `server.js`).
  - **Ne jamais committer, publier ni partager ce dossier.**
- **Firmware de distribution (`category: "distribution"`, `containsSecrets: false`)** :
  - Compilé sans aucun secret réel.
  - Ne peut pas fonctionner de manière autonome sur Wi-Fi/IA tant qu'un mécanisme de configuration post-flashage des identifiants n'est pas ajouté dans une future version.


---

## Packaging générique distribuable (v0.4.0)

```bash
npm run firmware:build:generic
```

- Compile `m5stack-cores3-generic` avec `-Iinclude-generic` prioritaire et `-DVOICEKIT_GENERIC_FIRMWARE=1`.
- Vérifie l'absence totale de secrets personnels et de placeholders dans `firmware.bin`.
- Génère le paquet dans `firmware-packages/generic/voicekit-studio-v0.4.0-generic/` + `latest.json` (`category: "generic"`, `containsSecrets: false`).
- `firmware-packages/local/` reste strictement réservé aux builds personnels développeur et n'est jamais servi par `server.js`.
- Le champ `signature` du manifeste distingue explicitement l'intégrité SHA-256 de la signature d'authenticité Ed25519 appliquée lors de la publication officielle.
