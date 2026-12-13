# Guide de test matériel rapide — VoiceKit Studio v0.5.1

La version **v0.5.1** unifie l'interface graphique autour de deux vues intégrées (**Mon assistant** et **Mon CoreS3**) sans modifier le firmware, la bibliothèque VoiceKit, le protocole USB, l'audio ni la sauvegarde automatique.

Aucune réinstallation, aucune réinitialisation et aucune nouvelle saisie des identifiants ne sont nécessaires.

---

## Prérequis

- Votre **M5Stack CoreS3** déjà configuré (validé en v0.5.0.1).
- Un câble **USB-C data** relié à votre PC.
- **VoiceKit Studio v0.5.1** démarré (`start.bat` ou `npm start`) et ouvert dans Google Chrome ou Microsoft Edge (`http://127.0.0.1:3000`).

---

## QUICK-01 — Navigation et conversation

1. Branchez et connectez votre CoreS3 déjà configuré via **Connecter mon CoreS3**.
   - Vérifiez que **Mon assistant** s'affiche par défaut avec vos réglages réels, la représentation 4:3 du CoreS3 et le bouton **🎙 PARLER**.
2. Cliquez sur **Mon CoreS3** dans l'en-tête.
   - Vérifiez que les sections **Connexions**, **Services IA** et **Mes assistants** affichent vos informations réelles, que les trois sections techniques (**Maintenance et mises à jour**, **Diagnostic**, **Réinitialisation**) sont fermées par défaut, et que le CoreS3 reste connecté.
3. Cliquez sur **Mon assistant** pour revenir au Studio.
4. Engagez une conversation vocale avec **Oscar** via **🎙 PARLER** (puis **TERMINER**).

### Résultat attendu

- Navigation fluide entre **Mon assistant** et **Mon CoreS3**.
- Informations exactes et cohérentes sur les deux vues.
- Connexion USB conservée sans coupure ni sauvegarde inutile.
- Conversation vocale fonctionnelle de bout en bout.

---

**FIN DES TESTS UTILISATEUR.**
