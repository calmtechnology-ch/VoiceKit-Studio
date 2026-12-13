# Test matériel rapide — VoiceKit Studio v0.6.0 (Web Edition)

Ce document définit l'**unique test matériel manuel** à exécuter avant la publication publique de la Web Edition sur GitHub Pages.

> **Aucun reflashage** ni réinitialisation du CoreS3 existant n'est requis pour ce test.

---

## QUICK-01 — Web Edition (prévisualisation statique de `dist-web/`)

### Prérequis
- Un M5Stack CoreS3 déjà configuré (ex. avec **Oscar**).
- Google Chrome ou Microsoft Edge sur Windows 11.
- Distribution générée et vérifiée (`npm run build:web` et `npm run verify:web`).

### Étapes exactes

1. Lancer la prévisualisation strictement statique de `dist-web/` (sans `server.js`) sous le chemin GitHub Pages :
   ```powershell
   npm run preview:web -- --base-path /VoiceKit-Studio --port 4173
   ```
2. Ouvrir **`http://127.0.0.1:4173/VoiceKit-Studio/`** dans **Google Chrome** (ou Microsoft Edge).
3. Brancher votre CoreS3 déjà configuré en USB.
4. Cliquer sur **Connecter mon CoreS3** et autoriser le port USB dans la fenêtre du navigateur si nécessaire (première autorisation sur cette nouvelle adresse).
5. Vérifier l'apparition directe de **Mon assistant** (avec le pied de page `VoiceKit Studio v0.6.0 · Web Edition · CalmTechnology`).
6. Engager une conversation vocale réelle avec **Oscar** (**🎙 PARLER** → question → **TERMINER** → écoute de la réponse).
7. Recharger la page (`F5`) et vérifier la **reconnexion automatique** sans nouvelle fenêtre d'autorisation.

### Résultat attendu

- Application 100 % fonctionnelle sans `server.js`.
- Interface identique à la v0.5.2 (avec liens discrets *Confidentialité* et *Aide connexion USB* dans le pied de page).
- Connexion USB Web Serial fonctionnelle.
- Conversation vocale réelle opérationnelle.
- Reconnexion automatique après rechargement de la page.
- Aucune perte des réglages du CoreS3.

### Statut
- **QUICK-01 (Web Edition statique locale)** : `À EXÉCUTER SUR MATÉRIEL RÉEL`

---

## Validation post-publication (phase séparée)

Une fois le déploiement GitHub Pages déclenché manuellement (`deploy-web.yml`) et l'adresse HTTPS publique en ligne :
- **PUB-01** : Répéter `QUICK-01` depuis l'adresse HTTPS publique.
- **PUB-02** : Valider l'installation complète du firmware générique (`v0.4.0`) depuis l'adresse HTTPS sur un CoreS3 vierge ou dédié aux tests, puis configuration Wi-Fi + IA + autonomie débranchée.
