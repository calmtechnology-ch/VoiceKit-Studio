# Créer votre première application Quiz — VoiceKit Studio v0.7.0

Grâce au moteur d'applications déclaratif de **VoiceKit Studio v0.7.0**, vous pouvez ajouter de nouveaux thèmes ou modifier les questions d'un quiz **en éditant uniquement un fichier JSON**, sans écrire de code C++ et sans recompiler le firmware du CoreS3.

---

## 1. Où se trouve le fichier JSON du Quiz ?

Le catalogue du quiz se trouve dans :

```text
public/apps/interactive-quiz.json
```

Les questions ne sont pas dupliquées dans le firmware : VoiceKit Studio lit ce fichier, applique vos paramètres (thème, nombre de questions, langue, voix, correction, ordre) et transfère uniquement le quiz configuré vers votre CoreS3 par USB.

---

## 2. Ajouter un nouveau thème en JSON

Ouvrez `public/apps/interactive-quiz.json` et ajoutez un nouvel objet dans le tableau `"topics"` :

```json
{
  "id": "history",
  "label": {
    "fr": "histoire",
    "en": "history"
  },
  "title": {
    "fr": "Histoire",
    "en": "History"
  },
  "questions": [
    {
      "id": "his-001",
      "text": {
        "fr": "En quelle année la Confédération suisse a-t-elle adopté sa Constitution fédérale moderne ?",
        "en": "In which year did Switzerland adopt its modern Federal Constitution?"
      },
      "answers": [
        { "fr": "1815", "en": "1815" },
        { "fr": "1848", "en": "1848" },
        { "fr": "1874", "en": "1874" }
      ],
      "correctIndex": 1
    }
  ]
}
```

### Règles à respecter

1. **`id`** : minuscules, chiffres, `-` ou `_` uniquement.
2. **`answers`** : exactement **3 réponses** (`A`, `B`, `C`), chacune avec `fr` et `en`.
3. **`correctIndex`** : `0` pour A, `1` pour B, `2` pour C.
4. **Longueur** : gardez des textes clairs et concis pour un affichage confortable sur l'écran `320 × 240` du CoreS3.
5. **Zéro secret** : ne placez jamais de clé API, mot de passe ou jeton dans un fichier JSON d'application (ils sont automatiquement rejetés par le validateur).
6. **Taille maximale** : `32 Ko` pour le JSON transféré (jusqu'à `50` questions par quiz).

---

## 3. Tester immédiatement sur votre CoreS3

1. Rechargez VoiceKit Studio dans Chrome ou Edge (`npm start` pour l'édition locale, ou `npm run build:web` pour reconstruire l'édition Web).
2. Ouvrez l'onglet **Applications** → **Quiz interactif** → **Configurer**.
3. Sélectionnez votre nouveau thème dans la phrase interactive.
4. Cliquez sur **Essayer le quiz** pour le tester immédiatement sur votre CoreS3 sans modifier votre application enregistrée, ou **Activer sur mon CoreS3** pour l'enregistrer en fonctionnement autonome.
5. Exécutez `npm test` pour vérifier automatiquement la validité de votre JSON.
