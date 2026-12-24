#!/usr/bin/env bash
# Mette nell'APK la cornice e l'ultimo solver dell'autore con sopra le nostre correzioni.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
git clone --quiet https://github.com/HonorCodes/a-temple-solver "$work"
if [ -s correzioni.patch ]; then
  git -C "$work" -c user.name=ci -c user.email=ci@localhost am --3way "$PWD/correzioni.patch"
fi
(cd "$work" && node --test)
rm -rf android/app/src/main/assets
mkdir -p android/app/src/main/assets/temple
cp -r "$work"/{index.html,style.css,logo.svg,temple.webp,LICENSE,assets} android/app/src/main/assets/temple/
find "$work" -maxdepth 1 -name '*.mjs' ! -name '*.test.mjs' -exec cp {} android/app/src/main/assets/temple/ \;
cp -r guscio/* android/app/src/main/assets/
