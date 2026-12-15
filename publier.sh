#!/usr/bin/env bash
# Publie Trois fois par jour sur GitHub.
#
#   ./publier.sh                     vérifie, met à jour le README, publie
#   ./publier.sh --liens             teste en plus chaque lien (plus lent)
#   ./publier.sh --verifier          vérifie seulement, ne publie rien
#   ./publier.sh -m "mon message"    message de commit personnalisé
#
# Rien n'est envoyé si une vérification échoue.

set -euo pipefail
cd "$(dirname "$0")"

LIENS=""; SEUL=""; MESSAGE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --liens) LIENS="--liens" ;;
    --verifier) SEUL="oui" ;;
    -m) shift; MESSAGE="${1:-}" ;;
    *) echo "Option inconnue : $1"; exit 1 ;;
  esac
  shift
done

echo
echo "Trois fois par jour · publication"
echo "---------------------------------"

command -v node >/dev/null || { echo "Node est nécessaire : brew install node"; exit 1; }

echo
echo "1. Syntaxe du script"
node --check trois-fois-par-jour.js && echo "  trois-fois-par-jour.js : correct"

echo
echo "2. Contenu"
node verifier.js $LIENS

if [ -n "$SEUL" ]; then echo "Vérification seule, rien n'a été publié."; exit 0; fi

echo
echo "3. README"
compte() { node -e "const d=require('./$1');console.log(Array.isArray(d)?d.length:(d.histoires||[]).length)"; }
MOTS=$(compte mots.json); DATES=$(compte dates.json); ARTISTES=$(compte artistes.json); HISTOIRES=$(compte histoires.json)
JOURS=$(( MOTS < DATES ? (MOTS < ARTISTES ? MOTS : ARTISTES) : (DATES < ARTISTES ? DATES : ARTISTES) ))
LIGNE="<!--compteurs-->$MOTS mots, $DATES dates, $ARTISTES artistes et $HISTOIRES folles histoires, soit $JOURS jours sans répétition.<!--/compteurs-->"
if grep -q '<!--compteurs-->' README.md; then
  node -e "
    const fs=require('fs');const p='README.md';
    fs.writeFileSync(p, fs.readFileSync(p,'utf8').replace(/<!--compteurs-->[\s\S]*?<!--\/compteurs-->/, process.argv[1]));
  " "$LIGNE"
  echo "  compteurs mis à jour : $MOTS / $DATES / $ARTISTES / $HISTOIRES"
else
  echo "  pas de balise <!--compteurs--> dans le README, rien à mettre à jour"
fi

echo
echo "4. Publication"
if [ -z "$(git status --porcelain)" ]; then
  echo "  rien à publier, le dépôt est déjà à jour"
  exit 0
fi
git status --short | sed 's/^/  /'
echo
read -r -p "  Publier ces changements sur GitHub ? [o/N] " REPONSE
case "$REPONSE" in
  o|O|oui|Oui) ;;
  *) echo "  annulé, rien n'a été envoyé"; exit 0 ;;
esac

git add -A
git commit -m "${MESSAGE:-Mise à jour du contenu : $MOTS mots, $DATES dates, $ARTISTES artistes, $HISTOIRES histoires}"
BRANCHE=$(git rev-parse --abbrev-ref HEAD)
git push origin "$BRANCHE"

echo
echo "  publié sur la branche $BRANCHE"
echo "  les contenus sont servis depuis raw.githubusercontent.com, la mise à jour"
echo "  arrive sur les téléphones au prochain rafraîchissement du widget."
echo
