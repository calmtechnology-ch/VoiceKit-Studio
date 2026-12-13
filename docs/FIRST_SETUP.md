# Guide de première utilisation — VoiceKit Studio v0.6.0

Ce guide présente les étapes simples pour démarrer votre assistant vocal sur **M5Stack CoreS3**, aussi bien en **Web Edition (HTTPS)** qu'en **Local Edition (`http://127.0.0.1:3000`)**, avec la **connexion intelligente**.

---

## Ce dont vous avez besoin

- 1 × **M5Stack CoreS3** et son câble **USB-C data**.
- 1 × ordinateur (Windows 11) avec **Google Chrome** ou **Microsoft Edge**.
- 1 × réseau **Wi-Fi 2,4 GHz**.
- 1 × clé API **Google Gemini** ou **OpenAI** (une seule suffit pour commencer).

---

## 1. Première connexion (autorisation unique du navigateur)

1. Ouvrez VoiceKit Studio dans Chrome ou Edge :
   - **Web Edition** : ouvrez directement l'adresse HTTPS de VoiceKit Studio (aucune installation locale requise).
   - **Local Edition** : double-cliquez sur **`start.bat`** (ou lancez `npm start`) puis ouvrez **`http://127.0.0.1:3000`**.
2. Branchez votre CoreS3 à votre ordinateur en USB.
3. Cliquez sur **Connecter mon CoreS3** et sélectionnez votre appareil dans la fenêtre du navigateur.

### Pourquoi Chrome ou Edge demande-t-il cette autorisation ?

Par sécurité, les navigateurs Web n'autorisent jamais un site à accéder à un périphérique USB sans votre accord explicite. Une fois que vous avez sélectionné votre CoreS3, Chrome ou Edge mémorise cette autorisation pour ce navigateur et pour l'origine Web exacte.

> Si vous utilisiez déjà la Local Edition (`http://127.0.0.1:3000`), une première autorisation USB est nécessaire lors de votre première visite sur l'adresse Web HTTPS. Ensuite, la reconnexion automatique fonctionne de manière identique.

---

## 2. Reconnexion automatique lors des utilisations suivantes

Dès la deuxième utilisation :
- **Au démarrage** : branchez votre CoreS3 puis ouvrez `http://127.0.0.1:3000`. VoiceKit Studio détecte automatiquement votre appareil autorisé, vérifie son firmware, lit sa configuration réelle et ouvre directement **Mon assistant** (ou **Configuration** s'il manque le Wi-Fi ou une clé IA).
- **Branchement à chaud** : vous pouvez aussi ouvrir VoiceKit Studio d'abord, puis brancher votre CoreS3 ensuite — la connexion démarre automatiquement sans clic supplémentaire.
- **Débranchement et rebranchement** : si vous débranchez le câble USB, l'application revient proprement à l'accueil (*« Votre CoreS3 a été déconnecté. »*). Dès que vous le rebranchez, la connexion reprend automatiquement.
- **Déconnexion volontaire** : si vous cliquez sur **Mon CoreS3 → Déconnecter**, la reconnexion automatique est mise en pause pour cet appareil afin de ne pas vous reconnecter immédiatement contre votre gré. Cliquez sur **Connecter mon CoreS3** (ou débranchez/rebranchez le câble) pour reprendre.

---

## 3. Configurer en une seule page (première configuration)

Si votre CoreS3 n'est pas encore configuré :
1. **Wi-Fi** : si demandé, touchez **Configuration USB** sur l'écran de votre CoreS3. Choisissez votre réseau Wi-Fi 2,4 GHz dans la liste (ou saisissez son nom), entrez le mot de passe et cliquez sur **Se connecter**.
2. **Intelligence artificielle** : choisissez **Google Gemini** ou **OpenAI**, collez votre clé API (un lien officiel est fourni pour en obtenir une) et cliquez sur **Vérifier et enregistrer**.
3. Dès que les deux étapes sont validées, cliquez sur **Essayer mon assistant**.

---

## 4. Parler, personnaliser et gérer votre CoreS3

- **Mon assistant** : cliquez sur **🎙 PARLER**, posez votre question, puis cliquez sur **TERMINER**. Cliquez sur les mots jaune-vert pour personnaliser votre assistant — vos réglages sont enregistrés automatiquement après 2 secondes.
- **Mon CoreS3** (dans l'en-tête) : modifiez le Wi-Fi, ajoutez ou changez une clé API, gérez vos profils, ou ouvrez les sections techniques repliables (**Maintenance et mises à jour**, **Diagnostic**, **Réinitialisation**).
- Débranchez le câble USB : votre CoreS3 continue de fonctionner **en autonomie sans ordinateur**.

---

## 5. Cas particuliers : plusieurs CoreS3, port occupé, réautorisation

### Utiliser plusieurs CoreS3
- Si plusieurs CoreS3 compatibles sont branchés en même temps, VoiceKit Studio ne devine pas : une petite fenêtre **Choisissez votre CoreS3** affiche vos appareils reconnus (avec leur nom et service IA réellement connus) et vous laisse cliquer sur **Connecter**.
- Si un second CoreS3 est branché pendant que vous utilisez déjà le premier, VoiceKit Studio conserve votre session active sans basculer automatiquement.
- Pour changer manuellement d'appareil, cliquez sur **Mon CoreS3 → Déconnecter**, puis **Choisir un autre appareil**.

### Résoudre un problème de port occupé
Si VoiceKit Studio indique que votre CoreS3 est peut-être utilisé par une autre application :
1. Fermez tout programme susceptible d'utiliser le port série (PlatformIO Serial Monitor, Arduino IDE, terminal série ou un second onglet VoiceKit Studio).
2. Cliquez sur **Réessayer** (ou **Choisir un autre appareil** si vous avez un second CoreS3).

### Réautoriser un appareil
Si vous avez révoqué les permissions série dans les paramètres de Chrome/Edge (icône de cadenas / réglages du site à gauche de la barre d'adresse), changé de navigateur ou changé de port USB reconnu comme nouveau périphérique par Windows :
1. Cliquez simplement sur **Connecter mon CoreS3**.
2. Sélectionnez votre CoreS3 dans la fenêtre du navigateur pour renouveler l'autorisation.
