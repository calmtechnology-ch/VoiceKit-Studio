# Rapport d'implémentation — VoiceKit-Studio v0.2.0.1

**Date** : 2026-12-13  
**Version précédente** : `v0.2.0`  
**Version cible** : `v0.2.0.1` — *Simple Mode UX Improvements*  
**Firmware CoreS3** : `v0.1.0.2` / `VoiceKit v0.6.7.2` (**inchangé**)

---

## 1. Corrections réalisées

- **Contraste et fidélité graphique** : restauration complète des couleurs attendues de la maquette (`#FFFFFF` pour le texte normal, `#E1FF67` pour les paramètres interactifs et boutons principaux, `#163B36` pour le texte sur fond jaune-vert, fond translucide arrondi avec texte blanc pour les boutons secondaires dont **Déconnecter**).
- **En-tête compact sur une ligne** : suppression complète du `<select>` de profil dans l'en-tête ; nouvelle disposition CSS Grid 3 zones (`logo + badge v0.2.0.1` | `[ Simple | Expert ]` | `● CoreS3 · ● Wi-Fi · [Connecter / Déconnecter]`) visant une hauteur de 65 à 85 px sur ordinateur, avec puissance Wi-Fi en dBm placée dans l'infobulle et dans l'onglet Connexion.
- **Intégration du sélecteur de profil dans Personnalité** : le profil est désormais le premier mot interactif de la phrase (*« Je veux que mon assistant soit [mon assistant personnel Oscar ▾]. »*), s'appuyant sur `profilesManager`, avec menu contextuel enrichi (coche `✓`, nom naturel, courte description), confirmation uniquement en cas de risque de perte de modifications manuelles, et indicateur `Profil <nom> modifié` sans jamais altérer les fichiers JSON d'origine.
- **Simplification ergonomique de tous les onglets** :
  - **Conversation** : phrase épurée (fournisseur, langue, voix lisible `Alloy`/`Kore`, écoute réelle, ton) + section dépliable `Style et accent`.
  - **Écoute** : suppression des termes `RMS` et `ms` de la vue principale ; déclenchement unique affiché en texte normal sans fausse flèche ; filtrage du silence `normal` (valeurs recommandées VoiceKit `VoiceCaptureValidator`) ou `personnalisé` (sans inventer de seuils arbitraires ni écraser les valeurs personnalisées) + section dépliable `Réglages détaillés`.
  - **Audio** : formulations simples sans termes internes (`TTS`, `ES7210`, `AW88298`), bouton `Tester le haut-parleur`.
  - **Actions** : message clair et aperçu visuel non interactif.
  - **Connexion** : langage naturel fidèle à l'état réel ; données techniques (RSSI, firmware, VoiceKit, protocole, session, modèles, note sécurité `secrets.h`) regroupées dans `Informations techniques`.
  - **Avancé** : sections dépliables dédiées (`Réglages détaillés du microphone`, `Instructions système`, `Diagnostics`, `Mémoire`, `Journaux`, `Import, export et restauration`) et accès direct au mode Expert.
- **Aide contextuelle `ⓘ`** : remplacement des longs paragraphes techniques permanents par un bouton `ⓘ` ouvrant une explication courte avec section dépliable `En savoir plus`. Les avertissements importants (redémarrage nécessaire après modification des instructions) restent directement visibles.
- **Cohérence du langage et pied de page** : tutoiement homogène dans toute l'interface Simple, infobulles explicites sur `Essayer` / `Enregistrer` / `Restaurer`, pied de page épuré (`VoiceKit Studio v0.2.0.1 — CalmTechnology`).

---

## 2. Causes des problèmes CSS

1. **Règle de réinitialisation trop spécifique dans `public/css/simple-mode.css`** :
   - La règle `.vk-main button { font: inherit; color: inherit; cursor: pointer; }` avait une spécificité de **`(0, 1, 1)`** (1 classe + 1 élément).
   - Elle prenait donc le pas sur toutes les règles à une seule classe **`(0, 1, 0)`**, notamment `.vk-field` (`color: var(--vk-lime)`), `.vk-btn-primary` (`color: var(--vk-ink-dark)`), `.vk-inline-speaker` et `.vk-inline-action`.
   - Conséquence : les paramètres interactifs apparaissaient en blanc (`inherit`) au lieu de `#E1FF67`, et le bouton **Enregistrer** affichait un texte blanc sur fond jaune-vert.
   - **Correction** : remplacement par `:where(.vk-main) :where(button)` de spécificité **`(0, 0, 0)`** (et `:where(.vk-main button):disabled`), permettant à la cascade CSS normale de s'appliquer sans recours à `!important`.
2. **Bouton Déconnecter sans classe secondaire** :
   - Dans `public/js/simple/simpleView.js`, lors de la connexion USB, seule la ligne `connectBtn.classList.toggle('vk-btn-primary', !connected)` était exécutée : la classe primaire était retirée sans ajouter `.vk-btn-ghost`, laissant le bouton avec l'apparence native claire du navigateur et un texte blanc illisible.
   - **Correction** : ajout symétrique de `connectBtn.classList.toggle('vk-btn-ghost', connected)` (ainsi que sur le bouton de l'onglet Connexion).

---

## 3. Fichiers modifiés

| Fichier | Nature de la modification |
| --- | --- |
| `public/index.html` | Nouvel en-tête compact sans `<select>` de profil, ajout du bouton d'aide `ⓘ`, infobulles `Essayer`/`Enregistrer`/`Restaurer`, pied de page simplifié, version `v0.2.0.1`. |
| `public/css/simple-mode.css` | Correction de la cascade CSS via `:where()`, en-tête compact CSS Grid, styles du bouton `ⓘ`, de la coche `✓`, des dialogues de confirmation/aide et du badge `Profil modifié`. |
| `public/js/simple/profileHelper.js` | **Nouveau module pur** : formulations françaises naturelles des profils, options du menu contextuel, détection de profil modifié, règle de confirmation anti-écrasement, adaptation voix compatible, détection et restauration du filtrage du silence (`normal` / `custom`). |
| `public/js/simple/capabilityResolver.js` | Ajout de `formatVoiceDisplayName()` (`alloy → Alloy`, `kore → Kore`), descriptions fournisseurs sans identifiants techniques bruts. |
| `public/js/simple/fieldEditor.js` | Support des coches `✓`, noms de voix lisibles, ajout de `openConfirm()` (confirmation in-app) et `openHelp()` (aide contextuelle `ⓘ` avec `En savoir plus`). |
| `public/js/simple/sentenceDefinitions.js` | Simplification des 7 onglets, intégration du profil dans Personnalité, simplification Écoute/Audio/Actions/Connexion/Avancé, ajout de `getTabHelpContent()`. |
| `public/js/simple/simpleView.js` | En-tête compact (`vk-btn-ghost` sur Déconnecter), branchement du bouton `ⓘ`, confirmation conditionnelle de changement de profil, sections dépliables épurées (`Réglages détaillés`, `Informations techniques`, etc.). |
| `public/js/simple/livePanel.js` | Noms de voix lisibles et tutoiement cohérent dans les résumés d'états réels. |
| `public/js/app.js` | Suppression du listener `#simple-profile-select`, chargement des profils via `buildDraftFromProfile()`, actions `resetSilenceFiltering` et `restoreConfig`, tutoiement cohérent des notifications. |
| `public/js/diagnostics.js` | Version d'application mise à jour en `VoiceKit-Studio v0.2.0.1`. |
| `package.json` | Version mise à jour en `0.2.0.1`. |
| `tests/interactive-config.test.mjs` | Mise à jour du test de rendu simplifié et ajout de 4 suites de tests v0.2.0.1 (23 tests au total). |
| `README.md`, `CHANGELOG.md`, `docs/INTERACTIVE_CONFIGURATION.md`, `docs/TEST_PLAN.md` | Mise à jour documentation v0.2.0.1. |
| `docs/QUICK_TEST_V0201.md` | Nouveau guide de tests rapides `UX-01` à `UX-06`. |
| `docs/V0201_IMPLEMENTATION_REPORT.md` | Présent rapport. |

---

## 4. Fonctionnement du nouveau sélecteur de profil

- **Source unique** : le sélecteur lit directement `state.profilesManager.getAllProfiles()` (les 6 profils JSON dans `profiles/` + d'éventuels profils locaux importés ou dupliqués). Aucune liste indépendante codée en dur n'a été créée.
- **Rendu intégré** : le jeton `profileSelection` utilise le moteur `sentenceRenderer.js` et s'affiche en jaune-vert (`#E1FF67`) comme premier paramètre interactif de Personnalité (*« Je veux que mon assistant soit [mon assistant personnel Oscar ▾]. »*).
- **Menu contextuel** : au clic, `fieldEditor.js` ouvre la `<dialog>` ancrée près du texte avec une coche `✓` sur le profil actif, son libellé français naturel et sa description.
- **Protection des réglages manuels** : `shouldConfirmProfileSwitch()` compare `draftConfig` aux profils connus et à l'état sauvegardé/appliqué. Si aucune modification manuelle ne risque d'être perdue, le changement est immédiat ; sinon, une confirmation in-app (*« Charger le profil … remplacera certains de tes réglages actuels. »*) propose `[ Charger le profil ]` ou `[ Annuler ]`.
- **Aucune écriture automatique** : la sélection charge le profil cloné dans `draftConfig` (avec vérification de compatibilité de la voix), actualise tous les onglets et le mode Expert, passe l'état en modifications en attente, et n'envoie aucune commande USB (`apply_config` / `save_config`).
- **Détection de personnalisation** : dès qu'un champ est modifié par rapport au profil d'origine, `getActiveProfileStatus()` affiche le badge `Profil <nom> modifié` sans jamais toucher aux fichiers JSON.

---

## 5. Simplifications ergonomiques

- **Conversation** : phrase centrée sur l'essentiel (fournisseur, langue, voix, écoute réelle, ton) ; `Style et accent` déplacé dans une section dépliable discrète.
- **Écoute** : analyse de `VoiceCaptureValidator.h` (VoiceKit v0.6.7.2) confirmant un seul jeu de seuils officiels recommandés (`380 RMS`, `250 ms`, `350 ms`, `120 ms`). Plutôt que d'inventer arbitrairement des seuils Faible/Fort non justifiés, la phrase propose `normal` (recommandé VoiceKit) et `personnalisé` (qui ouvre `Réglages détaillés` sans jamais écraser une valeur existante). Le déclenchement unique est affiché en texte normal sans flèche.
- **Audio** : suppression du jargon matériel (`TTS`, `ES7210`, `AW88298`) et du compteur RMS brut dans la vue principale ; bouton renommé `Tester le haut-parleur`.
- **Connexion** : phrases naturelles adaptées à l'état réel (connecté, connexion en cours, déconnecté, Wi-Fi actif/indisponible, disponibilité réelle Gemini/OpenAI) ; détails techniques et mention `secrets.h` déplacés dans `Informations techniques`.
- **Aide `ⓘ` & Pied de page** : suppression des paragraphes techniques permanents et de la mention `secrets.h` en pied de page ; toute l'aide détaillée reste accessible en un clic sur `ⓘ` → `En savoir plus`.

---

## 6. Résultats des tests automatisés

Commande exécutée : `npm test` (`node --test tests/*.test.mjs`)

- **Résultat global** : **23 / 23 PASS** (`0` échec, `0` ignoré, durée `~738 ms`).
- **Non-régression (19 tests existants)** :
  - 14/14 tests de `tests/voicekit-studio.test.mjs` PASS sans modification.
  - 5/5 tests de `tests/interactive-config.test.mjs` PASS (avec adaptation du test #1 aux phrases simplifiées Conversation/Connexion v0.2.0.1).
- **Nouveaux tests v0.2.0.1 (4 tests ajoutés)** :
  1. Sélection de profil intégrée dans Personnalité, formulations naturelles des 6 profils et détection `Profil Conteur modifié` sans altération du JSON source.
  2. Confirmation conditionnelle et annulation du changement de profil sans perte, sans sauvegarde NVS automatique et sans commande USB involontaire.
  3. Conservation des modifications entre onglets, synchronisation stricte Simple/Expert et adaptation automatique d'une voix incompatible après chargement de profil.
  4. Onglet Écoute simplifié (sans `RMS`/`ms` ni fausse flèche), conservation des valeurs micro personnalisées, restauration sélective du filtrage normal et présence de l'aide contextuelle `ⓘ` sur les 7 onglets.

---

## 7. Vérifications visuelles réellement effectuées

- **Vérification automatisée dans Chrome** : **NON EXÉCUTÉE** (le serveur `chrome_devtools` n'a pas pu se connecter au navigateur hôte : `DevToolsActivePort` absent car le débogage distant Chrome n'était pas activé sur la machine).
- **Vérification statique effectuée** : contrôle direct des règles CSS dans `public/css/simple-mode.css` (`:where(.vk-main) :where(button)` de spécificité `0,0,0`, couleurs `#FFFFFF`, `#E1FF67`, `#163B36`, `vk-btn-ghost` translucide, grille d'en-tête compacte `min-height: 64px`), ainsi que vérification par assertions automatisées dans `tests/interactive-config.test.mjs` (absence de `#simple-profile-select`, présence de `:where(.vk-main) :where(button)`, présence de `v0.2.0.1`).
- Conformément à la règle de sincérité, **aucun test visuel navigateur n'est déclaré PASS** sans exécution réelle.

---

## 8. Tests restant à réaliser

À exécuter manuellement dans Chrome/Edge selon **[docs/QUICK_TEST_V0201.md](QUICK_TEST_V0201.md)** :

1. **UX-01** : vérification visuelle réelle des styles calculés (jaune-vert `#E1FF67`, boutons `Enregistrer` et `Déconnecter`, hauteur d'en-tête 65–85 px, absence de débordement horizontal en `1920×1080`, `1600×900`, `1366×768`, `1280×720`).
2. **UX-02 & UX-03** : sélection de profil depuis Personnalité, badge `Profil Conteur modifié`, confirmation et annulation du changement de profil.
3. **UX-04** : vérification visuelle de l'onglet Écoute, de la fenêtre d'aide `ⓘ` et de la section `Réglages détaillés`.
4. **UX-05** : aller-retour Simple ↔ Expert avec conservation des réglages.
5. **UX-06** : test matériel réel avec le M5Stack CoreS3 connecté en USB (écoute de voix, `Essayer`, `PARLER`, `TERMINER`, `STOP`).

---

## 9. Confirmation relative au firmware

**Aucun reflashage du M5Stack CoreS3 n'est nécessaire.**  
Aucun fichier sous `firmware/` n'a été modifié ; le firmware `v0.1.0.2`, la bibliothèque `VoiceKit v0.6.7.2` et le protocole USB NDJSON v1 restent strictement inchangés.
