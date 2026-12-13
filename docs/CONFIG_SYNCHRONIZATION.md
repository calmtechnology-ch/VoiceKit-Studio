# Synchronisation des configurations — VoiceKit Studio v0.4.0

---

## 1. Principe fondamental

**Le CoreS3 est la référence par défaut lors de la connexion.**

Lorsque l'utilisateur ouvre VoiceKit Studio et connecte un CoreS3 déjà configuré sans avoir modifié volontairement de réglages sur le PC, les réglages actifs du CoreS3 sont chargés automatiquement, **sans aucune fenêtre de confirmation**.

---

## 2. Suivi des modifications réelles

VoiceKit Studio distingue explicitement :
- `initialConfig` : valeurs par défaut au chargement de la page.
- `lastSyncedConfig` : dernière configuration connue comme synchronisée avec le CoreS3.
- `draftConfig` : brouillon affiché dans l'interface.
- `appliedConfig` : configuration active en RAM sur le CoreS3.
- `savedConfig` : configuration enregistrée en NVS sur le CoreS3.
- `userModifiedFields` : ensemble des champs modifiés volontairement par l'utilisateur.
- `lastDeviceId` : identifiant matériel du dernier CoreS3 connecté.

Toute initialisation automatique, ouverture d'onglet, rafraîchissement de diagnostics ou modification annulée (ramenée à sa valeur d'origine) est ignorée ou purgée par `pruneRevertedModifiedFields()`.

La comparaison (`areConfigsBusinessEqual`) normalise les valeurs métier et est **indépendante de l'ordre des propriétés JSON**.

---

## 3. Matrice de décision (8 cas)

| Cas | Situation | Action |
| :--- | :--- | :--- |
| **1** | Connexion normale, aucune modification volontaire sur le PC | Chargement automatique depuis le CoreS3 (aucune fenêtre) |
| **2** | Configurations PC et CoreS3 identiques | Considérées synchronisées (aucune fenêtre) |
| **3** | Modifications volontaires hors connexion différant du CoreS3 | Ouverture de la fenêtre de comparaison visuelle |
| **4** | Reconnexion USB sans changement local | Relecture automatique du CoreS3 (aucune fenêtre) |
| **5** | Déconnexion USB pendant une modification | Brouillon conservé ; comparaison à la reconnexion |
| **6** | Redémarrage du CoreS3 | Relecture des réglages actifs/enregistrés ; protection des changements en attente |
| **7** | Premier branchement d'un CoreS3 générique non configuré | Ouverture directe de l'assistant de première configuration |
| **8** | Connexion à un autre CoreS3 (`deviceId` différent) | Jamais d'application automatique ; avertissement dans la fenêtre de comparaison |

---

## 4. Fenêtre de comparaison et fusion contrôlée

En cas de conflit réel, la fenêtre **« Quelle configuration veux-tu utiliser ? »** affiche uniquement les paramètres différents avec des intitulés en français (zéro nom JSON, zéro secret, aperçu dépliable pour les instructions longues) :
- **Garder les réglages du CoreS3** : charge les réglages de l'appareil sur le PC.
- **Utiliser les réglages du PC** : effectue une **fusion contrôlée 3-voies** (`mergeLocalChangesOntoRemote`) appliquant uniquement les champs modifiés sur le PC en préservant les autres réglages du CoreS3 et la cohérence fournisseur/voix, puis applique en RAM (jamais d'écriture NVS automatique).
- **Annuler** : conserve les deux configurations sans transmission et suspend l'application automatique (`conflictSuspended = true`) jusqu'à résolution.
