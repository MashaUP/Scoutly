#!/usr/bin/env bash
# Una lettura sola di eBay da questa macchina, senza chiavi: dice se i server di questo fornitore vengono accettati.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker compose --env-file .env -f deploy/compose.yml run --rm --no-deps -v "$PWD/scripts/prova-ebay.ts:/app/scripts/prova-ebay.ts:ro" lavoro node scripts/prova-ebay.ts "$@"
