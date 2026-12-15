pio run -d firmware -t upload

- Vérifier en une seule ligne (uniquement les commits)

git fetch origin && git diff --stat HEAD origin/main

Aucune sortie : le contenu de votre branche locale est exactement le même que origin/main (ajoutez git status pour vérifier aussi les fichiers non suivis ou modifiés).

ou 

git fetch origin
git status -sb

## main...origin/main

------------------------------------------------------

4. Procédure pour essayer la version locale
Lancer le serveur local : npm start (ou start.bat).
Ouvrir http://localhost:3000 dans Chrome ou Edge.
Brancher le M5Stack CoreS3 en USB-C et installer/mettre à jour le firmware générique v0.5.1 depuis Installation & récupération (ou Mon CoreS3).
Exécuter les 6 tests matériels QUICK-01 à QUICK-06 dans QUICK_TEST_V071.md.

