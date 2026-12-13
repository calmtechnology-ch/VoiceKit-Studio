# Configuration interactive — VoiceKit-Studio v0.3.0

## 1. Principe général

VoiceKit-Studio v0.3.0 propose une **interface unique** fondée sur des **phrases interactives en français**.

L'utilisateur lit une phrase naturelle et clique directement sur les mots en jaune-vert (`#E1FF67`) pour modifier un paramètre dans une fenêtre contextuelle ancrée au mot sélectionné. Les modifications compatibles sont transmises **automatiquement en mémoire vive (RAM)** au CoreS3 connecté via `configSyncController.js`, sans aucune écriture NVS automatique.

- **Déterministe** : aucune IA supplémentaire n'interprète les phrases ; chaque mot interactif est lié directement à une propriété réelle de `StudioConfig`.
- **Zéro simulation** : toutes les opérations vocales et de flashage sont exécutées réellement sur le M5Stack CoreS3.
- **Interface unique** : le mode Expert et le bouton Essayer ont été supprimés après migration de toutes leurs fonctions utiles dans les 7 onglets et leurs sections dépliables.

---

## 2. Les 7 onglets du Mode Simple (v0.2.0.1)

Chaque onglet dispose d'un bouton d'aide contextuelle `ⓘ` donnant une explication courte en langage naturel, accompagnée d'une section dépliable « En savoir plus » pour les détails techniques et les limitations du firmware.

1. **Conversation** : phrase épurée reliant fournisseur (`Gemini` / `OpenAI`), langue, voix (noms lisibles `Alloy`, `Kore`, avec filtre de genre et bouton haut-parleur 🔊 pour écoute réelle via `voicePreview.js`) et ton. Une section dépliable « Style et accent » permet d'ajuster finement le style vocal et l'accent optionnel.
2. **Personnalité** : formulation naturelle (*« Mon assistant est [Oscar, mon assistant personnel ▾]. »*), menu structuré avec `[ + Créer un profil ]`, bloc compact de 3 lignes pour les instructions personnalisées avec bouton explicite `✎ Modifier`, sections dépliables `Identité de l’assistant` et `Gérer mes profils sur ce PC`.
3. **Écoute** : phrase en langage naturel sans jargon technique (`RMS`, `ms`) ; déclenchement unique (Push-to-Talk à deux appuis) affiché en texte normal, durée maximale en secondes, filtrage du silence `normal` (valeurs recommandées VoiceKit) ou `personnalisé`, avec section dépliable « Réglages détaillés » pour les seuils exacts.
4. **Audio** : voix + bouton 🔊, volume (curseur `0–100 %` avec prévisualisation), activation/coupure du haut-parleur, phrase de test personnalisable et bouton `Tester le haut-parleur` (`test_tone`).
5. **Actions** : message clair indiquant que les actions personnalisées seront disponibles dans une prochaine version, accompagné d'un aperçu visuel non interactif.
6. **Connexion** : phrases en langage naturel reflétant l'état réel USB, Wi-Fi et disponibilité des services Gemini/OpenAI, + section dépliable « Informations techniques » (RSSI en dBm, versions firmware/VoiceKit/protocole, session, modèles et note sécurité `secrets.h`).
7. **Avancé** : sections dépliables dédiées (`Réglages détaillés du microphone`, `Instructions système`, `Diagnostics`, `Mémoire`, `Journaux`, `Import, export et restauration`) et bouton direct **« Ouvrir le mode Expert »**.

---

## 3. Architecture du moteur de phrases interactives

```text
public/js/simple/
├── capabilityResolver.js   # Capacités réelles (connecté vs hors ligne), bascule Gemini <-> OpenAI, noms lisibles
├── profileHelper.js        # Formulations naturelles des profils, détection de modification, confirmation, filtrage silence
├── fieldEditor.js          # Fenêtre contextuelle <dialog> (select, voice, text, textarea, range, confirm, aide ⓘ)
├── sentenceRenderer.js     # Rendu DOM pur (zéro innerHTML) + évaluation déclarative testable
├── sentenceDefinitions.js  # Définition des 7 onglets simplifiés + contenus d'aide contextuelle ⓘ
├── livePanel.js            # Panneau CoreS3 en direct (getContextualButtonSpec + computeConfigActionStates)
└── simpleView.js           # En-tête compact, onglets, compléments d'onglets et orchestration du Mode Simple

public/css/
└── simple-mode.css         # Identité visuelle #08686f / #E1FF67, cascade :where(), en-tête compact, scopé body.mode-simple
```

### Garanties de sécurité et de synchronisation
- Construction 100 % par API DOM (`createElement`, `textContent`, `createElementNS`), aucune injection HTML.
- Partage strict de `state` (`draftConfig`, `appliedConfig`, `savedConfig`, `capabilities`, `deviceStatus`, `syncUncertain`, `promptRequiresReboot`, `configBusy`, `voicePreviewPhase`).
- Seule la préférence d'affichage (`simple` / `expert`) est stockée dans `localStorage` (`voicekit_studio_ui_mode_v1`).
- Hors connexion : les catalogues locaux sont marqués comme non vérifiés et les actions matérielles sont désactivées ; à la reconnexion USB, les modifications locales préparées hors ligne sont protégées par une confirmation explicite.
