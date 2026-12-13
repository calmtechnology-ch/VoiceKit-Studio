# Plan de test QUICK — VoiceKit Studio v0.3.0

**Version testée** : `v0.3.0` — *Unified Studio & Web Flasher*  
**Firmware CoreS3** : `v0.1.0.2` / `VoiceKit v0.6.7.2`  
**Environnement cible** : Windows 11 · Google Chrome ou Microsoft Edge · `http://127.0.0.1:3000`

> Conformément à la règle de sincérité, tous les tests matériels et visuels navigateur non encore exécutés sur machine physique portent le statut **NON TESTÉ**.

---

## Tests fonctionnels & synchronisation

| ID | Scénario | Résultat attendu | Statut |
| :--- | :--- | :--- | :--- |
| **QUICK-01** | Ouvrir `http://127.0.0.1:3000`. Vérifier la nouvelle interface unique et l'en-tête. | Interface unique à phrases interactives (aucun bouton Simple/Expert, aucun bouton Essayer). En-tête compact sur une ligne : Logo + `VoiceKit Studio` + `v0.3.0` à gauche ; `⚡ Firmware` + `CoreS3` + `Wi-Fi` + `Connecter` à droite. | **NON TESTÉ** |
| **QUICK-02** | Connecter le CoreS3 en USB et vérifier la synchronisation initiale. | Pastilles `CoreS3` et `Wi-Fi` actives (RSSI en infobulle), configuration lue depuis le CoreS3, panneau `CoreS3 en direct` affiche `Prêt` et `Touche PARLER pour dialoguer`. | **NON TESTÉ** |
| **QUICK-03** | Modifier le volume dans `Audio` sans bouton Essayer, puis tester le haut-parleur. | Le volume est appliqué automatiquement en RAM après validation du curseur (badge `Modifications non enregistrées`), sans écriture NVS automatique. Le bip matériel / voix reflète réellement le nouveau volume. | **NON TESTÉ** |
| **QUICK-04** | Changer de voix dans `Conversation`, écouter la voix (🔊) puis effectuer une conversation. | La voix s'applique automatiquement, la lecture sur le CoreS3 utilise la nouvelle voix et la conversation fonctionne. | **NON TESTÉ** |
| **QUICK-05** | Basculer `Gemini` → `OpenAI` puis revenir à `Gemini`. | La voix s'adapte automatiquement, la bascule passe par `Reconnexion en cours…` puis redevient active **sans timeout `apply_config`**. | **NON TESTÉ** |
| **QUICK-06** | Tester `PARLER`, `TERMINER`, `STOP` et démarrer une nouvelle conversation. | Transitions conformes (`PARLER` → `TERMINER` → `ANNULER`/`STOP`), `STOP` prioritaire immédiat, message `Interruption transmise au CoreS3.` disparaissant automatiquement après quelques secondes. | **NON TESTÉ** |
| **QUICK-07** | Dans `Personnalité`, ouvrir le menu des profils, cliquer sur `+ Créer un profil`, créer un profil personnalisé, fermer puis rouvrir l'application. | Le profil apparaît dans le menu et dans `Gérer mes profils sur ce PC`, et reste présent après fermeture/réouverture du navigateur. Les 6 profils d'origine restent protégés. | **NON TESTÉ** |
| **QUICK-08** | Cliquer sur `Enregistrer`, redémarrer le CoreS3, puis reconnecter. | Les réglages enregistrés sont conservés après redémarrage (NVS). Le bouton `Restaurer` est désactivé lorsque la config active correspond déjà à la sauvegarde. | **NON TESTÉ** |

---

## Tests du flasheur Web

| ID | Scénario | Résultat attendu | Statut |
| :--- | :--- | :--- | :--- |
| **FLASH-01** | Cliquer sur `⚡ Firmware` (même déconnecté) et sélectionner le dossier d'un paquet local généré par `npm run firmware:build`, **sans lancer d'écriture**. | La fenêtre `Installer ou mettre à jour VoiceKit` s'ouvre, valide le manifeste et les empreintes SHA-256, affiche version, VoiceKit, taille et compatibilité, sans aucune écriture flash. | **NON TESTÉ** |
| **FLASH-02** | Cliquer sur `Sélectionner le CoreS3` pour lancer l'identification du processeur et la vérification du paquet. | Le port VoiceKit est libéré proprement, le processeur `ESP32-S3` est détecté réellement, la compatibilité est confirmée et la confirmation du modèle M5Stack CoreS3 est demandée. | **NON TESTÉ** |
| **FLASH-03** | Sélectionner un paquet invalide ou altéré (ex. SHA-256 modifié ou `firmware.bin` seul) dans la fenêtre Firmware. | Refus explicite avec message compréhensible, aucune opération d'écriture autorisée. | **NON TESTÉ** |
| **FLASH-04** | Après confirmation explicite de l'utilisateur (`Le firmware actuellement installé sera remplacé.`), exécuter une **Mise à jour** réelle sur le CoreS3. | Progression réelle 0–100 % avec octets écrits, phases réelles (`Connexion au chargeur de démarrage` → `Identification` → `Préparation` → `Écriture` → `Vérification` → `Redémarrage`), avertissement de ne pas débrancher le câble USB. | **NON TESTÉ** |
| **FLASH-05** | Après `FLASH-04`, vérifier le redémarrage, la reconnexion `hello`, les versions retournées et la conservation des réglages NVS. | Distinction claire entre écriture réussie et reconnexion réussie ; versions vérifiées ; réglages NVS conservés en mode Mise à jour. | **NON TESTÉ** |
| **FLASH-06** | Tester ultérieurement une **Installation complète** sur un CoreS3 vierge ou dédié aux essais. | Écriture des 4 images (`bootloader.bin`, `partitions.bin`, `boot_app0.bin`, `firmware.bin`) aux adresses PlatformIO vérifiées, démarrage autonome et reconnexion `hello` fonctionnelle. | **NON TESTÉ** |
