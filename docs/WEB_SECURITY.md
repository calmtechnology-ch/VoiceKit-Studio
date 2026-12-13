# Sécurité et confidentialité — VoiceKit Studio v0.6.0 (Web Edition)

## 1. Flux de données vérifiés dans le code

| Donnée | Parcours réel | Stockage navigateur | Envoi au serveur d'hébergement |
| --- | --- | --- | --- |
| Mot de passe Wi-Fi | Navigateur → CoreS3 via USB (`Web Serial`) | Jamais (`localStorage`/`sessionStorage`) | Jamais |
| Clés API Gemini / OpenAI | Navigateur → CoreS3 via USB (`Web Serial`) | Jamais (`localStorage`/`sessionStorage`) | Jamais |
| Conversations vocales | CoreS3 ↔ Fournisseur IA (Wi-Fi TLS) | Jamais | Jamais |
| Profils personnalisés (sans secrets) | Navigateur (`localStorage`) + CoreS3 (USB) | Oui (nettoyés par `stripSecretsAndUnknownFields`) | Jamais |
| Identifiants USB connus (VID/PID, nom) | Navigateur (`localStorage`, `knownDevicesStore.js`) | Oui (données non sensibles uniquement) | Jamais |

---

## 2. Contrôles techniques en place

- **Liste explicite de distribution (`tools/build-web.mjs`)** : seuls les fichiers autorisés de `public/`, `profiles/`, `firmware-packages/generic/` (validé sans secrets) et `esptool-js/bundle.js` + `LICENSE` sont copiés dans `dist-web/`. Les dossiers `node_modules/`, `.git/`, `firmware-packages/local/`, `secrets.h`, `.env` et `server.js` ne sont jamais inclus.
- **Vérification automatisée (`npm run verify:web`)** : vérifie l'intégrité SHA-256 des binaires, l'absence de secrets (motifs API + valeurs de `secrets.h` si présent localement), l'absence de routes `/api/` ou de références `localhost`/`127.0.0.1`, et la présence de la CSP.
- **Politique de sécurité du contenu (CSP)** dans `dist-web/index.html` :
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
  ```
  - Aucune requête réseau externe (`connect-src 'self'`), aucun CDN, aucune télémétrie, aucun analytics, aucun cookie de suivi.
  - Aucun script inline (`script-src 'self'`), zéro `eval()` / `new Function()`.
- **Protection anti-XSS** : audit confirmé sans `innerHTML`, `outerHTML`, `insertAdjacentHTML` ni `document.write` dans `public/js/` ; construction DOM via `document.createElement` et `textContent`.
- **Autorisations physiques et USB** :
  - `navigator.serial.requestPort()` n'est jamais appelé automatiquement.
  - Les opérations sensibles sur le CoreS3 conservent l'autorisation physique sur l'écran tactile.
- **Test de confidentialité automatisé (`WEB-H`)** : intercepte toutes les requêtes HTTP lors d'une configuration complète avec des secrets fictifs uniques et vérifie leur absence totale des requêtes réseau, des URL et du stockage navigateur.

---

## 3. Limites réelles du modèle de sécurité

Il est important de documenter honnêtement ce que la Web Edition garantit et ne garantit pas :

1. **Intégrité vs authenticité du firmware** : les empreintes **SHA-256** dans `data/firmware-catalog.json` et `manifest.json` protègent contre la corruption réseau ou un paquet incomplet. Tant que le manifeste et les fichiers `.bin` sont servis depuis la même origine HTTPS sans vérification de signature cryptographique indépendante (ex. clé publique Ed25519 séparée), SHA-256 ne prouve pas à lui seul une authenticité indépendante de l'hébergeur.
2. **Journaux standards de l'hébergeur statique** : lors du chargement normal de la page et des fichiers statiques, l'hébergeur (par exemple GitHub Pages) reçoit les requêtes HTTP usuelles (adresse IP, navigateur/User-Agent, fichiers statiques demandés). Aucun identifiant Wi-Fi, clé API ni conversation n'y transite.
3. **Fournisseurs IA tiers** : les conversations vocales sont traitées directement par Google Gemini ou OpenAI selon le compte API configuré par l'utilisateur et leurs conditions/tarifs respectifs.
4. **Confiance dans le poste et le navigateur** : les extensions de navigateur ayant accès à la page ou un poste compromis restent hors du périmètre de protection de l'application Web.
