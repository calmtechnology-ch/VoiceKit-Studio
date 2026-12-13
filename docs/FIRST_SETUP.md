# Guide de première utilisation — VoiceKit Studio v0.5.0

Ce guide présente les étapes simples pour démarrer votre assistant vocal sur **M5Stack CoreS3**, sans aucune connaissance technique.

---

## Ce dont vous avez besoin

- 1 × **M5Stack CoreS3** et son câble **USB-C data**.
- 1 × ordinateur (Windows 11) avec **Google Chrome** ou **Microsoft Edge**.
- 1 × réseau **Wi-Fi 2,4 GHz**.
- 1 × clé API **Google Gemini** ou **OpenAI** (une seule suffit pour commencer).

---

## 1. Connecter votre CoreS3

1. Double-cliquez sur **`start.bat`** (ou lancez `npm start`) puis ouvrez `http://127.0.0.1:3000` dans Chrome ou Edge.
2. Branchez votre CoreS3 à votre ordinateur en USB.
3. Cliquez sur **Connecter mon CoreS3** et sélectionnez son port USB.

VoiceKit Studio analyse automatiquement votre CoreS3 :
- **Si VoiceKit n'est pas encore installé**, l'application vous propose de cliquer sur **Installer VoiceKit** (progression : *Préparation → Installation → Vérification → Redémarrage*).
- **Si votre CoreS3 est déjà configuré**, le **Studio** s'ouvre directement.
- **S'il manque le Wi-Fi ou une clé API**, la page **Configuration** s'affiche automatiquement.

---

## 2. Configurer en une seule page

1. **Wi-Fi** : si demandé, touchez **Configuration USB** sur l'écran de votre CoreS3. Choisissez votre réseau Wi-Fi 2,4 GHz dans la liste (ou saisissez son nom), entrez le mot de passe et cliquez sur **Se connecter**.
2. **Intelligence artificielle** : choisissez **Google Gemini** ou **OpenAI**, collez votre clé API (un lien officiel est fourni pour en obtenir une) et cliquez sur **Vérifier et enregistrer**.
3. Dès que les deux étapes sont validées, cliquez sur **Essayer mon assistant**.

---

## 3. Parler et personnaliser dans le Studio

- Cliquez sur **🎙 PARLER**, posez votre question, puis cliquez sur **TERMINER**.
- Pour changer le nom, le service IA, la langue, la voix, le volume ou la personnalité, cliquez simplement sur les mots jaune-vert.
- Vos réglages sont **enregistrés automatiquement** sur votre CoreS3 après 2 secondes (**✓ Modifications enregistrées**).
- Débranchez le câble USB : votre assistant continue de fonctionner **sans ordinateur**.

---

## Modifier le Wi-Fi, une clé API ou un profil plus tard

Cliquez sur l'icône **⚙** en haut à droite pour accéder aux **Paramètres avancés** :
- **Connexion** : changer de réseau Wi-Fi, modifier ou supprimer une clé API, déconnecter le CoreS3.
- **Assistants et profils** : charger, créer, importer/exporter un profil ou restaurer la dernière sauvegarde.
- **Maintenance** : vérifier la version ou mettre à jour VoiceKit.
- **Diagnostic** et **Réinitialisation** : informations techniques et remise à zéro avec confirmation.
