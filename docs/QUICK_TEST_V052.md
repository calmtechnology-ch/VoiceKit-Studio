# Guide de test matériel rapide — VoiceKit Studio v0.5.2

La version **v0.5.2 — Connexion intelligente** simplifie radicalement la connexion USB entre VoiceKit Studio et votre **M5Stack CoreS3**, sans modifier le firmware, la bibliothèque VoiceKit, le protocole USB, le fonctionnement vocal, la sauvegarde automatique ni les procédures Wi-Fi / IA.

Aucune réinstallation du firmware, aucune réinitialisation du CoreS3 et aucune nouvelle saisie des identifiants ne sont nécessaires.

---

## Prérequis

- Votre **M5Stack CoreS3** déjà configuré et **précédemment autorisé** dans Google Chrome ou Microsoft Edge sur `http://127.0.0.1:3000`.
  *(Si c'est la toute première fois sur ce navigateur ou cette origine Web, autorisez une première fois le port USB via **Connecter mon CoreS3**, puis rechargez la page.)*
- Un câble **USB-C data** relié à votre PC.
- **VoiceKit Studio v0.5.2** démarré (`start.bat` ou `npm start`) et accessible sur `http://127.0.0.1:3000`.

---

## QUICK-01 — Connexion transparente

1. Branchez votre **CoreS3** en USB.
2. Ouvrez **VoiceKit Studio** dans Chrome ou Edge (`http://127.0.0.1:3000`).
3. Vérifiez que **Mon assistant** apparaît automatiquement, avec vos réglages réels.
4. Débranchez puis rebranchez le câble USB du **CoreS3**.
5. Vérifiez que l'application revient proprement à l'accueil (*« Votre CoreS3 a été déconnecté. »*) puis rétablit automatiquement la connexion dès le rebranchement.
6. Dites **« Bonjour »** à votre assistant (via **🎙 PARLER** / **TERMINER** ou depuis l'écran tactile du CoreS3).

### Résultat attendu

- Aucun sélecteur natif de port série lorsque l'autorisation navigateur est disponible et que l'appareil est identifiable sans ambiguïté.
- Aucun clic de connexion nécessaire au démarrage ni au rebranchement.
- Reconnexion automatique fluide après débranchement / rebranchement.
- Conversation vocale fonctionnelle de bout en bout.

---

**FIN DES TESTS UTILISATEUR.**
