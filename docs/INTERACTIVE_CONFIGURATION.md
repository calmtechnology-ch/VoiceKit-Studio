# Configuration interactive — VoiceKit-Studio v0.2.0

## 1. Principe général

VoiceKit-Studio v0.2.0 introduit un **Mode Simple** fondé sur des **phrases interactives en français**, inspiré de la maquette `docs/mockups/VoiceKit-Studio-v2.html`.

L'utilisateur lit une phrase naturelle et clique directement sur les mots en jaune-vert (`#E1FF67`) pour modifier un paramètre dans une fenêtre contextuelle ancrée au mot sélectionné.

- **Déterministe** : aucune IA supplémentaire n'interprète les phrases ; chaque mot interactif est lié directement à une propriété réelle de `StudioConfig` (`provider`, `language`, `voice`, `style`, `tone`, `accent`, `assistantName`, `role`, `responseLength`, `systemPrompt`, `volume`, `muted`, `mic.*`).
- **Zéro simulation** : toutes les opérations vocales (écoute de voix, bip matériel, capture Push-to-Talk, conversation IA, télémétrie) sont exécutées réellement par le M5Stack CoreS3.
- **Double mode `[ Simple ] [ Expert ]`** : bascule instantanée dans l'en-tête sans reconnexion USB ni perte de modification. Le Mode Expert conserve intégralement l'interface `v0.1.0.2`.

---

## 2. Les 7 onglets du Mode Simple

1. **Conversation** : fournisseur IA (`Gemini` / `OpenAI`), langue, voix (avec filtre de genre et bouton haut-parleur 🔊 pour écoute réelle via `voicePreview.js`), style, ton et accent optionnel.
2. **Personnalité** : nom de l'assistant, rôle, ton, longueur des réponses, consigne principale (éditeur multiligne avec compteur de caractères `N / 1500`), accès rapide aux 6 profils préconfigurés, section dépliable des instructions effectives et avertissement `promptRequiresReboot`.
3. **Écoute** : mode Push-to-Talk à 2 clics (`je touche l'écran` / `je touche à nouveau l'écran`), durées minimale/maximale de parole, seuil de rejet du silence (RMS), bouton `Valeurs recommandées VoiceKit` (`RECOMMENDED_MIC_CONFIG`). Les modes non supportés (Wake Word, maintien, arrêt automatique après silence) apparaissent explicitement indisponibles avec explication.
4. **Audio** : voix + bouton 🔊, volume (curseur `0–100 %`), activation/muet du haut-parleur, phrase de test personnalisable, bouton `Test du haut-parleur (bip matériel)` (`test_tone`) et niveau microphone réel (`micLevelRms`).
5. **Actions** : écran sobre signalant que les actions personnalisées ne sont pas encore disponibles dans cette version du firmware, avec un aperçu illustratif clairement marqué non disponible.
6. **Connexion** : phrases en lecture seule alimentées exclusivement par les données réelles du CoreS3 (carte, USB, version firmware, version VoiceKit, Wi-Fi, RSSI, disponibilité Gemini/OpenAI, session IA) + actions `Connecter` / `Déconnecter` / `Actualiser`. Aucun secret n'est jamais exposé.
7. **Avancé** : sections dépliables pour les paramètres VAD avancés, instructions système effectives, diagnostics et mémoire temps réel, journaux série récents, import/export JSON et bouton direct **« Ouvrir le mode Expert »**.

---

## 3. Architecture du moteur de phrases interactives

```text
public/js/simple/
├── capabilityResolver.js   # Capacités réelles (connecté vs hors ligne), bascule Gemini <-> OpenAI
├── fieldEditor.js          # Fenêtre contextuelle <dialog> (select, voice, text, textarea, range, number, boolean)
├── sentenceRenderer.js     # Rendu DOM pur (zéro innerHTML) + évaluation déclarative testable
├── sentenceDefinitions.js  # Définition des 7 onglets reliée aux champs réels de StudioConfig
├── livePanel.js            # Panneau CoreS3 en direct (getContextualButtonSpec + computeConfigActionStates)
└── simpleView.js           # En-tête, onglets, compléments d'onglets et orchestration du Mode Simple

public/css/
└── simple-mode.css         # Identité visuelle #08686f / #E1FF67, responsive clamp(), scopé body.mode-simple
```

### Garanties de sécurité et de synchronisation
- Construction 100 % par API DOM (`createElement`, `textContent`, `createElementNS`), aucune injection HTML.
- Partage strict de `state` (`draftConfig`, `appliedConfig`, `savedConfig`, `capabilities`, `deviceStatus`, `syncUncertain`, `promptRequiresReboot`, `configBusy`, `voicePreviewPhase`).
- Seule la préférence d'affichage (`simple` / `expert`) est stockée dans `localStorage` (`voicekit_studio_ui_mode_v1`).
- Hors connexion : les catalogues locaux sont marqués comme non vérifiés et les actions matérielles sont désactivées ; à la reconnexion USB, les modifications locales préparées hors ligne sont protégées par une confirmation explicite.
