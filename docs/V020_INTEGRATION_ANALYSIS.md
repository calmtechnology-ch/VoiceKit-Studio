# Analyse d'intégration — VoiceKit-Studio v0.2.0 (Interactive Configuration)

## 1. Synthèse de l'analyse préalable

L'analyse complète du projet existant (`v0.1.0.2`), de la maquette de référence (`docs/mockups/VoiceKit-Studio-v2.html`), du firmware CoreS3 (`firmware/include/AppConfig.h`, `firmware/src/VoiceController.cpp`, `firmware/src/SerialProtocol.cpp`, `firmware/src/ProfileManager.cpp`) et des tests automatisés (`tests/voicekit-studio.test.mjs`, 14/14 passants en référence) montre que :

1. **Aucune modification du firmware ni de VoiceKit n'est nécessaire** : le protocole USB NDJSON v1 existant (15 commandes + 11 événements asynchrones) et la structure `StudioConfig` (schéma v1) exposent déjà toutes les capacités réelles nécessaires à la v0.2.0.
2. **Le firmware reste en `v0.1.0.2`** (aucun reflashage obligatoire du CoreS3) et l'application Web passe en **`v0.2.0`**.
3. **Deux modes partageant le même noyau applicatif** :
   - **Mode Simple** (par défaut) : interface en phrases interactives fidèle à `docs/mockups/VoiceKit-Studio-v2.html`, organisée en 7 onglets (`Conversation`, `Personnalité`, `Écoute`, `Audio`, `Actions`, `Connexion`, `Avancé`).
   - **Mode Expert** : interface complète `v0.1.0.2` conservée sans régression.
   - Les deux modes partagent strictement le même `serialClient`, le même objet `state`, les mêmes validations (`configuration.js`), le même orchestrateur `voicePreview.js`, les mêmes profils (`profiles.js`) et les mêmes diagnostics (`diagnostics.js`).
4. **Suppression stricte de tous les comportements fictifs de la maquette** :
   - Suppression de `window.speechSynthesis` (remplacé par `voicePreview.js` → `test_voice` réel sur le CoreS3).
   - Suppression des simulations chronométrées (`setTimeout` sur `#device`) et des faux états (`usb`, `network`, `api` fictifs).
   - Suppression de la sauvegarde locale simulée dans `localStorage` pour la configuration matérielle (seule la préférence d'affichage `Simple` / `Expert` est mémorisée dans `localStorage`, en plus des profils personnalisés déjà gérés par `profiles.js`).

---

## 2. Tableau de correspondance maquette ↔ capacités réelles

| Fonction de la maquette | Paramètre existant (`StudioConfig` / `state`) | Commande USB éventuelle | Support natif | Support par instruction système | Fonction indisponible | Décision d'intégration |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Fournisseur IA (`service`)** | `draftConfig.provider` (`gemini` \| `openai`) | `get_capabilities`, `apply_config`, `save_config` | Oui | Non | Non | **Intégrer nativement**. Filtrer/marquer selon `geminiKeyAvailable` / `openaiKeyAvailable` ; adapter automatiquement la voix si incompatible. |
| **Langue (`lang`)** | `draftConfig.language` (`fr-FR`, `fr-CH`, `en-US`, `en-GB`, `de-DE`, `it-IT`, `es-ES`) | `get_voices`, `apply_config`, `save_config` | Non (guidé via profil VoiceKit) | Oui | Non | **Intégrer** avec le catalogue réel `SUPPORTED_LANGUAGES` (préciser en infobulle/aide que c'est une préférence textuelle VoiceKit). |
| **Voix (`voice`)** | `draftConfig.voice` (catalogues Gemini / OpenAI) | `get_voices`, `apply_config`, `save_config` | Oui | Non | Non | **Intégrer nativement** avec filtre de genre optionnel dans le sélecteur contextuel et catalogue réel du fournisseur actif. |
| **Écoute rapide de la voix (`#read` 🔊)** | `voicePreview.js` + `state.testPhrase` | `apply_config` (patch vocal seul) + `test_voice` + `stop` | Oui | Non | Non | **Intégrer** via `voicePreview.js` sur le CoreS3 réel. Supprimer `window.speechSynthesis`. Afficher les phases réelles + `STOP`. |
| **Style vocal** *(absent de la maquette, présent en v0.1.0.2)* | `draftConfig.style` (`natural`, `professional`, `expressive`, `narrative`) | `apply_config`, `save_config` | Non | Oui | Non | **Intégrer** dans l'onglet Conversation (et Expert) en précisant qu'il s'agit d'une préférence textuelle. |
| **Ton (`tone`)** | `draftConfig.tone` (`neutral`, `calm`, `warm`, `cheerful`, `serious`) | `apply_config`, `save_config` | Non | Oui | Non | **Intégrer** dans Conversation et Personnalité en mappant sur les 5 tons canoniques VoiceKit (ex. `warm` → « amical / chaleureux »). |
| **Accent** *(absent de la maquette, présent en v0.1.0.2)* | `draftConfig.accent` (0..64 car.) | `apply_config`, `save_config` | Non | Oui | Non | **Intégrer** de façon optionnelle/légère dans Conversation (ou Avancé) avec saisie texte bornée à 64 caractères. |
| **Nom de l'assistant** | `draftConfig.assistantName` (1..64 car.) | `apply_config`, `save_config` | Oui (affichage + prompt) | Oui | Non | **Intégrer** dans l'onglet Personnalité et la barre de profils. |
| **Rôle (`role`)** | `draftConfig.role` (0..128 car.) + 6 profils (`profiles/`) | `apply_config`, `save_config` | Non | Oui | Non | **Intégrer** dans Personnalité : accès rapide aux 6 profils existants + édition libre du rôle (max 128 car.). |
| **Longueur des réponses (`length`)** | `draftConfig.responseLength` (`short`, `medium`, `detailed`) | `apply_config`, `save_config` | Non | Oui | Non | **Intégrer** dans Personnalité (`courtes`, `moyennes`, `détaillées`). |
| **Consigne principale (`instruction`)** | `draftConfig.systemPrompt` (0..1500 car.) | `apply_config`, `save_config` | Non | Oui (reboot requis en conversation) | Non | **Intégrer** avec éditeur multiligne contextuel, compteur de caractères (`N / 1500`), aperçu dépliable du prompt effectif, et bandeau `promptRequiresReboot`. Ne jamais écraser le prompt lors d'un changement de ton/style. |
| **Déclenchement d'écoute (`start`) : toucher l'écran** | `draftConfig.interaction === 'ptt'` | `start_capture`, `finish_capture`, `stop` | Oui | Non | Non | **Intégrer nativement** (« je touche l'écran » / « je touche à nouveau l'écran »). |
| **Déclenchement d'écoute : Wake Word (`je prononce`), maintien bouton, arrêt auto après silence** | Non présent dans `StudioConfig` (`interactionModes: ["ptt"]`) | Aucune | Non | Non | **Oui** (non supporté dans VoiceKit v0.6.7.2 / firmware v0.1.0.2) | **Présenter comme options indisponibles** dans le sélecteur d'Écoute avec explication claire, sans activation possible. |
| **Validation locale du silence & durées micro (`seconds`)** | `draftConfig.mic.*` (`speechThresholdFloorRms`, `minSpeechDurationMs`, `minCaptureDurationMs`, `minConsecutiveSpeechMs`, `maxRecordDurationMs`, `silenceValidationMs`) | `apply_config`, `save_config` | Oui (`VoiceCaptureValidator`) | Non | Non | **Intégrer nativement** dans Écoute (durée max, seuil de rejet du silence, durée min, bouton valeurs recommandées `RECOMMENDED_MIC_CONFIG`). Ne pas confondre rejet du silence et fin de phrase automatique. |
| **Volume (`volume`)** | `draftConfig.volume` (0..100 %) | `apply_config`, `save_config` | Oui (AW88298) | Non | Non | **Intégrer nativement** dans Audio avec curseur contextuel (0–100 %) et regroupement debounce si connecté. |
| **Activation / Muet haut-parleur** | `draftConfig.muted` (booléen) | `apply_config`, `save_config` | Oui | Non | Non | **Intégrer nativement** dans Audio (« activé » / « muet »). |
| **Test sonore matériel & test vocal** | `state.testPhrase`, `deviceStatus.micLevelRms` | `test_tone`, `test_voice`, `get_status` | Oui | Non | Non | **Intégrer nativement** dans Audio + indicateur de niveau micro RMS réel. |
| **Débit de parole (`speed`)** | `capabilities.supportsSpeakingRate === false` | Aucune | Non | Non (pas de champ dédié) | **Oui** | **Ne pas exposer comme réglage natif**. Informer discrètement que VoiceKit v0.6.7.2 ne propose pas de réglage natif de vitesse (uniquement guidable dans les consignes). |
| **Sensibilité / gain matériel micro (`sensitivity`)** | `capabilities.supportsHardwareMicGain === false` | Aucune | Non | Non | **Oui** | **Ne pas exposer comme gain matériel ES7210**. Orienter vers les seuils réels de validation de parole (`speechThresholdFloorRms`) dans Écoute/Avancé. |
| **Actions personnalisées (`command`, `action`, `reply`, `enabled`)** | Aucun champ dans `StudioConfig` | Aucune | Non | Non | **Oui** | **Conserver l'onglet Actions** avec écran sobre indiquant l'indisponibilité dans cette version du firmware + aperçu illustratif clairement marqué « Non disponible » sans bouton d'exécution. |
| **État USB / Wi-Fi / Clé API (`usb`, `network`, `api`)** | `state.connectionState`, `state.deviceInfo`, `state.deviceStatus`, `state.capabilities` | `hello`, `get_capabilities`, `get_status` | Oui (lecture seule) | Non | Non | **Remplacer totalement les champs fictifs** par des phrases en lecture seule alimentées par les vraies données CoreS3 + actions réelles (`Connecter` / `Déconnecter` / `Actualiser`). Zéro secret affiché. |
| **Historique (`history`), Délai maximal (`delay`)** | Non présents dans `StudioConfig` | Aucune | Non | Non | **Oui** | **Supprimer ces paramètres fictifs**. Remplacer l'onglet Avancé par les vrais paramètres avancés existants (VAD, prompt effectif, diagnostics, mémoire, journaux série, import/export, réinitialisation, accès Mode Expert). |
| **Journal de diagnostic (`logs`)** | `state.diagnosticsManager` | `get_diagnostics` + événements | Oui | Non | Non | **Intégrer nativement** dans Avancé (métriques réelles + journaux série filtrables + export sans secrets). |
| **Panneau CoreS3 en direct (`#device`, `#test`)** | `state.deviceStatus`, `state.voicePreviewPhase`, `getContextualButtonSpec()` | `start_capture`, `finish_capture`, `stop` | Oui | Non | Non | **Remplacer la simulation** par le vrai panneau CoreS3 en direct synchronisé (`PARLER` / `TERMINER` / `ANNULER` / `STOP`) + commandes globales `[ Essayer ] [ Enregistrer ] [ Restaurer ]`. |

---

## 3. Architecture retenue pour v0.2.0

### Modules créés
- `public/js/simple/capabilityResolver.js` : résout les capacités réelles (connecté vs hors connexion), les fournisseurs disponibles, le catalogue de voix filtrable, les langues, et identifie clairement les catalogues locaux non vérifiés.
- `public/js/simple/fieldEditor.js` : fenêtre contextuelle (`<dialog>`) générique positionnée près du mot cliqué, bornée dans la fenêtre, supportant `select`, `voice`, `text`, `textarea` (avec compteur de caractères), `range`, `number`, `boolean`, navigation clavier, `Échap`, annulation sans modification et restauration du focus.
- `public/js/simple/sentenceRenderer.js` : moteur générique de rendu DOM pur (sans `innerHTML` pour les données dynamiques) supportant texte fixe, paramètres modifiables, valeurs en lecture seule, paramètres indisponibles, actions contextuelles (bouton haut-parleur 🔊) et éléments conditionnels.
- `public/js/simple/sentenceDefinitions.js` : définition déclarative des 7 onglets du Mode Simple (`Conversation`, `Personnalité`, `Écoute`, `Audio`, `Actions`, `Connexion`, `Avancé`) branchée directement sur les champs réels de `StudioConfig`.
- `public/js/simple/livePanel.js` : panneau CoreS3 en direct du Mode Simple utilisant exclusivement `state.deviceStatus`, `state.voicePreviewPhase`, `getContextualButtonSpec()` et `computeConfigActionStates()`.
- `public/js/simple/simpleView.js` : orchestrateur du Mode Simple (en-tête unifié, sélecteur de profil, onglets, phrase interactive, sections dépliables de Personnalité/Écoute/Audio/Avancé, panneau live).
- `public/css/simple-mode.css` : identité visuelle fidèle à la maquette (`#08686f` / `#258e92`, `#E1FF67`, `clamp()`, responsive 1920×1080 → 1280×720 et mobile, contraste accessible).

### Synchronisation Simple ↔ Expert
- `state.uiMode` (`'simple' | 'expert'`, défaut `'simple'`, persisté dans `localStorage` sous `voicekit_studio_ui_mode_v1`).
- Un seul `serialClient`, un seul `voicePreview`, un seul `state` dans `public/js/app.js`.
- Bascule instantanée par affichage/masquage des conteneurs `#simple-shell` et `#expert-shell` sans aucune reconnexion USB ni duplication d'écouteurs série.
- Protection des modifications locales en attente lors de la connexion USB : si l'utilisateur a préparé une configuration hors ligne différente de celle du CoreS3, une confirmation explicite lui propose de conserver son brouillon local ou de charger la configuration du CoreS3.
