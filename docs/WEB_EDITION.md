# VoiceKit Studio v0.6.0 — Web Edition

## 1. Principe

**VoiceKit Studio Web Edition** permet d'utiliser VoiceKit Studio directement depuis un navigateur compatible (Google Chrome ou Microsoft Edge sur ordinateur) via une adresse **HTTPS**, sans installer Node.js, Python, PlatformIO ni Arduino IDE sur le poste de l'utilisateur final.

Les deux éditions (**Local Edition** et **Web Edition**) sont produites à partir du **même code source** (`public/`), sans duplication de l'application et sans modifier le firmware CoreS3 (`v0.4.0`), le protocole USB NDJSON v1 ni la bibliothèque `VoiceKit v0.6.7.2`.

---

## 2. Parcours utilisateur complet

1. Ouvrir l'adresse HTTPS de VoiceKit Studio Web Edition dans **Google Chrome** ou **Microsoft Edge**.
2. Brancher le **M5Stack CoreS3** avec un câble USB-C de données.
3. Cliquer sur **Connecter mon CoreS3** et autoriser le port USB dans la fenêtre du navigateur (une seule fois par adresse Web).
4. Si le CoreS3 est vierge ou non préparé : cliquer sur **Installer ou récupérer VoiceKit** pour flasher directement le firmware générique officiel (`v0.4.0`, sans secrets) depuis le navigateur grâce à `esptool-js` embarqué sur la même origine.
5. Configurer le réseau **Wi-Fi 2,4 GHz** et le service IA (**Google Gemini** ou **OpenAI**) avec autorisation physique sur le CoreS3.
6. Personnaliser l'assistant via les phrases interactives (sauvegarde automatique après 2 secondes).
7. Engager une conversation vocale (**🎙 PARLER**).
8. Débrancher le CoreS3 : il fonctionne désormais en autonomie sans ordinateur.

---

## 3. Différences avec l'édition locale (`Local Edition`)

| Aspect | Local Edition (`server.js`) | Web Edition (`dist-web/`) |
| --- | --- | --- |
| Lancement | `start.bat` ou `npm start` (`http://127.0.0.1:3000`) | Hébergement statique HTTPS (ex. GitHub Pages) |
| Serveur applicatif | Node.js local (`server.js`) | Aucun (fichiers statiques uniquement) |
| Catalogue profils | `GET /api/profiles` | Fichier statique `data/profiles.json` |
| Catalogue firmware | `GET /api/firmware/catalog` | Fichier statique `data/firmware-catalog.json` |
| `esptool-js` | Servi depuis `node_modules/` | Copié dans `dist-web/vendor/esptool-js/` |
| Pied de page | `VoiceKit Studio v0.6.0 · Local Edition · CalmTechnology` | `VoiceKit Studio v0.6.0 · Web Edition · CalmTechnology` |
| Mise à jour interface | Mise à jour du dossier local | Simple rechargement de la page |

---

## 4. Transfert des profils personnalisés (Local ↔ Web)

Les profils personnalisés sont stockés dans le `localStorage` du navigateur, qui est isolé par origine (`http://127.0.0.1:3000` est distinct d'une adresse `https://...`).

Pour transférer vos assistants personnalisés de l'édition locale vers l'édition Web (aucun Cloud, aucun compte) :
1. Dans l'édition locale : ouvrir **Mon CoreS3 → Gérer mes assistants → Exporter JSON**.
2. Dans l'édition Web : ouvrir **Mon CoreS3 → Gérer mes assistants → Importer JSON**.

---

## 5. Compatibilité navigateur

- **Supportés** : Google Chrome (desktop) et Microsoft Edge (desktop), Windows 11 prioritaire.
- **Requis** : contexte sécurisé (`window.isSecureContext === true`, c'est-à-dire HTTPS ou `127.0.0.1`) et API Web Serial (`navigator.serial.getPorts`, `navigator.serial.requestPort`).
- Si Web Serial est indisponible ou si la page est ouverte en HTTP non sécurisé, un message clair s'affiche sans bouton de connexion inutilisable ni erreur JavaScript brute.
