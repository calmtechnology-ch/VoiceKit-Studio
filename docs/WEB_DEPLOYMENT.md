# Déploiement de VoiceKit Studio — Web Edition (GitHub Pages & Hébergement statique)

## 1. Prérequis mainteneur

- Node.js 18+ (Node 20 recommandé).
- Un paquet de firmware générique validé (sans secrets) dans `firmware-packages/generic/`.
  - S'il est absent, le générer avec : `npm run firmware:build:generic`.

---

## 2. Génération et vérification locales de `dist-web/`

```powershell
# 1. Générer la distribution statique autonome dist-web/
npm run build:web

# 2. Contrôler automatiquement l'intégrité, les SHA-256, la CSP et l'absence de secrets
npm run verify:web

# 3. Prévisualiser exactement dist-web/ sans server.js (racine ou sous-répertoire GitHub Pages)
npm run preview:web -- --base-path /VoiceKit-Studio --port 4173

# 4. Exécuter les tests navigateur Playwright exclusivement sur dist-web/
npm run test:web
```

> **Mode développement sans firmware** : `node tools/build-web.mjs --allow-missing-firmware` permet de tester l'interface Web sans binaire, mais produit une distribution explicitement marquée `complete: false` et refusée par `npm run verify:web` (non publiable).

---

## 3. Compatibilité de chemin et d'hébergement

La distribution `dist-web/` est conçue pour fonctionner sans modification :
- Dans un sous-répertoire GitHub Pages (ex. `/VoiceKit-Studio/`).
- À la racine d'un domaine HTTPS personnalisé (`/`).
- Sur tout hébergeur de fichiers statiques HTTPS.

Toutes les ressources (`css/`, `js/`, `data/`, `firmware/`, `vendor/esptool-js/`) sont résolues relativement à `document.baseURI` par `public/js/platform/resourceResolver.js`. Le fichier `.nojekyll` est généré automatiquement à la racine de `dist-web/`.

---

## 4. Déploiement sur GitHub Pages (Workflow manuel)

Le dépôt inclut le workflow :

`.github/workflows/deploy-web.yml`

### Caractéristiques de sécurité CI
- **Déclenchement manuel uniquement (`workflow_dispatch`)** : aucune publication automatique sur `push`.
- **Permissions minimales** : `contents: read`, `pages: write`, `id-token: write`.
- **Anti-concurrence** : groupe `pages` avec `cancel-in-progress: false`.
- **Artefact strict** : seul le contenu validé de `dist-web/` est uploadé via `actions/upload-pages-artifact@v3` et déployé via `actions/deploy-pages@v4`.
- **Option `verify_only`** : permet d'exécuter tout le pipeline CI (unit tests, build générique, `build:web`, `verify:web`, `test:web`) sans publier.

### Procédure de publication (opération distincte après validation)

1. Vérifier dans les paramètres du dépôt GitHub (`Settings → Pages`) que la source de déploiement est configurée sur **GitHub Actions**.
2. Aller dans l'onglet **Actions → Deploy VoiceKit Studio Web Edition (GitHub Pages)**.
3. Cliquer sur **Run workflow** (laisser `verify_only` décoché pour publier, ou coché pour un essai à blanc).
4. Une fois le déploiement terminé, vérifier l'adresse publique cible :
   `https://calmtechnology-ch.github.io/VoiceKit-Studio/`
5. Effectuer la validation matérielle finale (reconnexion + installation HTTPS sur un CoreS3 vierge).

---

## 5. Mises à jour ultérieures

- À chaque nouvelle version, `npm run build:web` calcule un `buildId` déterministe (hash SHA-256 du contenu) injecté dans `index.html` (`?v=<buildId>`) et dans `data/version.json`.
- Les utilisateurs bénéficient des évolutions Web par simple rechargement de page, sans reflashage tant que le protocole USB v1 et le firmware restent compatibles.
- Aucun Service Worker ni rechargement automatique forcé n'est introduit en v0.6.0.
