# Sécurité des identifiants — VoiceKit Studio v0.4.0

Ce document décrit de façon transparente comment VoiceKit Studio protège tes mots de passe Wi-Fi et clés API, ainsi que les limites techniques réelles de la plateforme ESP32-S3.

---

## 1. Transmission directe par USB (Web Serial)

- Les identifiants (mot de passe Wi-Fi, clé Gemini, clé OpenAI) sont transmis **directement du navigateur au CoreS3** via Web Serial API.
- Le serveur Node.js local (`server.js`) ne reçoit **jamais** les identifiants.
- Les champs sensibles sont masqués par défaut (affichage temporaire optionnel pendant la saisie) et effacés de la mémoire du formulaire dès validation, annulation ou fermeture.

---

## 2. Interdictions strictes côté navigateur et serveur

Les mots de passe et clés API sont strictement absents de :
- `localStorage`, `sessionStorage`, `IndexedDB`
- Profils JSON intégrés ou personnalisés
- Configurations exportées
- Diagnostics et journaux (filtrage défensif supplémentaire via `sanitizeLogText()`)
- URL et rapports de tests

Le firmware ne renvoie **jamais** une clé API enregistrée au navigateur : seuls des indicateurs booléens (`wifiConfigured`, `geminiKeyAvailable`, `openaiKeyAvailable`) et le nom du réseau (`wifiSsid`) sont exposés.

---

## 3. Séparation de stockage et autorisation physique sur le CoreS3

- **Espace NVS dédié (`vkcreds`)** : strictement séparé de la configuration générale de l'assistant (`vkstudio`).
- **Champ vide non destructif** : un champ vide n'efface jamais implicitement un identifiant déjà enregistré.
- **Validation avant remplacement** : un nouveau réseau Wi-Fi ou une nouvelle clé API est testé avant d'écraser une configuration fonctionnelle (repli automatique sur l'ancien Wi-Fi en cas d'échec).
- **Autorisation physique temporaire** : les opérations sensibles par USB (`configure_wifi`, `configure_provider`, `clear_provider`, `clear_credentials`) exigent une confirmation tactile physique sur l'écran du CoreS3 (**Configuration USB** / **AUTORISER**), valable pour une durée limitée.
- **SDK Wi-Fi non persistant** : `WiFi.persistent(false)` empêche le SDK ESP32 d'écrire une seconde copie silencieuse des identifiants Wi-Fi dans son propre namespace NVS.

---

## 4. Limites réelles du stockage NVS (transparence)

- Sur ESP32-S3 avec Arduino-ESP32 (`Preferences`), la partition NVS standard n'est **pas chiffrée matériellement par défaut**.
- VoiceKit Studio n'utilise **aucune clé de chiffrement universelle compilée dans le firmware** (ce qui serait une fausse sécurité) et n'active **aucun mécanisme matériel irréversible (eFuses / Flash Encryption / NVS Encryption)** automatiquement, afin de ne jamais bloquer ou verrouiller de façon irréversible le CoreS3 d'un utilisateur.
- **Conséquence pratique** : une personne disposant d'un accès physique complet au CoreS3 et d'outils de lecture directe de la mémoire Flash peut théoriquement lire le contenu de la partition NVS.
- Avant de prêter ou céder ton CoreS3, utilise **Avancé → Réinitialiser mon CoreS3 → Réinitialiser toutes les données de VoiceKit Studio** (effacement logique des espaces NVS `vkcreds` et `vkstudio`). Cet effacement logique ne constitue pas un effacement cryptographique matériel des blocs de wear-leveling Flash.
