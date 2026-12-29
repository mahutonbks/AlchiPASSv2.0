#!/usr/bin/env bash
# Remplace la base par une sauvegarde. L'ancienne base est mise de côté dans le volume.
set -euo pipefail
sauvegarde=$(realpath -e -- "${1:?Usage : deploiement/restaurer.sh <sauvegarde.db.gz>}")
cd "$(dirname "$0")/.."

gzip -t -- "$sauvegarde"
read -rp "Remplacer la base par $(basename "$sauvegarde") ? Les données plus récentes ne seront plus visibles. Taper oui : " reponse
[ "$reponse" = oui ] || { echo "Abandon."; exit 1; }

docker compose stop app
# Quoi qu'il arrive ensuite, l'application redémarre : l'import ne touche à rien si la sauvegarde est refusée.
trap 'docker compose up -d --no-build --wait app' EXIT
gzip -dc -- "$sauvegarde" | docker compose run --rm -T --no-deps app node src/importer-base.ts
