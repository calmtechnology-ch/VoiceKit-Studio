pio run -d firmware -t upload

- Vérifier en une seule ligne (uniquement les commits)

git fetch origin && git diff --stat HEAD origin/main

Aucune sortie : le contenu de votre branche locale est exactement le même que origin/main (ajoutez git status pour vérifier aussi les fichiers non suivis ou modifiés).

ou 

git fetch origin
git status -sb

## main...origin/main