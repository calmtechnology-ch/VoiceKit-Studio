# Guide de première installation — VoiceKit Studio v0.4.0

Ce guide t'explique comment transformer un **M5Stack CoreS3** neuf en assistant vocal autonome, **sans aucune compilation** ni manipulation de fichiers techniques.

---

## Prérequis

- Un **M5Stack CoreS3** et un câble USB-C de données.
- Un PC (Windows 11) avec **Google Chrome** ou **Microsoft Edge**.
- Un réseau **Wi-Fi 2,4 GHz**.
- Une clé API **Google Gemini** ou **OpenAI** (une seule suffit pour commencer).

---

## Étape 1 — Installer VoiceKit sur ton CoreS3

1. Lance VoiceKit Studio (`start.bat` ou `npm start`) puis ouvre `http://127.0.0.1:3000` dans Chrome ou Edge.
2. Branche ton CoreS3 en USB à ton ordinateur.
3. Clique sur **⚡ Firmware** dans l'en-tête.
4. Clique sur **Installer VoiceKit**.
5. Sélectionne le port USB de ton CoreS3, confirme le modèle, puis laisse ton CoreS3 branché pendant l'installation.
6. À la fin de la vérification, le CoreS3 redémarre automatiquement et affiche l'écran **Bienvenue !**.

---

## Étape 2 — Configurer ton assistant (5 étapes)

Dès la reconnexion du CoreS3 neuf, l'assistant de configuration s'ouvre automatiquement :

1. **Bienvenue** : clique sur **Commencer**.
2. **Wi-Fi** : touche **Configuration USB** sur l'écran du CoreS3 si demandé, choisis ton réseau Wi-Fi 2,4 GHz dans la liste (ou saisis un réseau masqué), renseigne ton mot de passe et clique sur **Tester la connexion**.
3. **Intelligence artificielle** : choisis **Gemini** ou **OpenAI**, renseigne ta clé API (tu peux utiliser le lien officiel **Obtenir une clé API ↗**) puis clique sur **Tester ma clé**.
4. **Personnalité** : choisis un profil (par exemple *Oscar*), la langue et une voix compatible, puis clique sur **Écouter la voix** pour l'entendre sur ton CoreS3.
5. **Première conversation** : clique sur **PARLER** pour essayer ton assistant, puis sur **Terminer la configuration** pour enregistrer tes réglages.

Dès que l'enregistrement est confirmé, tu peux débrancher ton CoreS3 et l'utiliser en totale autonomie, sans ordinateur.

---

## Modifier ton Wi-Fi ou tes clés API plus tard

Ouvre simplement l'onglet **Connexion** dans VoiceKit Studio :
- Section **Wi-Fi** : clique sur **Changer de réseau** (ton ancien réseau reste préservé si le test échoue).
- Section **Services IA** : ajoute, teste, remplace ou supprime indépendamment tes clés **Gemini** et **OpenAI**.
