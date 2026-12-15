#!/usr/bin/env bash
# Una lettura sola di Vinted da questa macchina: dice se i server di questo fornitore vengono accettati.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker compose --env-file .env -f deploy/compose.yml run --rm --no-deps -v "$PWD/scripts/prova-vinted.ts:/app/scripts/prova-vinted.ts:ro" lavoro node scripts/prova-vinted.ts "$@"
