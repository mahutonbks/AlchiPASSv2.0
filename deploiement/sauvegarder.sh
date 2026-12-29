#!/usr/bin/env bash
# Sauvegarde la base sans arrêter l'application, puis supprime les sauvegardes trop anciennes.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
set -a
# shellcheck source=/dev/null
. ./.env
set +a
dossier=${DOSSIER_SAUVEGARDES:?absent de .env}
retention=${RETENTION_JOURS:-30}

mkdir -p "$dossier"
fichier="$dossier/alchipass-$(date -u +%Y%m%dT%H%M%SZ).db.gz"
trap 'rm -f "$fichier.partiel"' EXIT
docker compose run --rm -T --no-deps app node src/exporter-base.ts </dev/null | gzip > "$fichier.partiel"
mv "$fichier.partiel" "$fichier"

# Seulement après une sauvegarde réussie.
find "$dossier" -maxdepth 1 -type f -name 'alchipass-*.db.gz' -mtime "+$retention" -delete
echo "Sauvegarde : $fichier"
