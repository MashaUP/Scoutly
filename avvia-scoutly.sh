#!/bin/sh
# Accende Scoutly su Mac o Linux: apri il Terminale in questa cartella e scrivi  sh avvia-scoutly.sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Per usare Scoutly serve Node.js: scarica la versione LTS da https://nodejs.org e riprova."
  exit 1
fi
exec node scripts/casa.mjs
