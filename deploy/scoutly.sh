#!/usr/bin/env bash
# I comandi di tutti i giorni sul server.
#   ./deploy/scoutly.sh avvia | ferma | stato | registro | aggiorna | copia | ripristina <file>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f .env ] || { echo "Manca il file .env: prima esegui ./deploy/installa.sh"; exit 1; }
COPIE="${COPIE:-copie}"
dc() { docker compose --env-file .env -f deploy/compose.yml "$@"; }
leggi() { sed -n "s/^$1=//p" .env | tail -1; }

salute() {
  for _ in $(seq 1 30); do
    if dc exec -T web node -e "fetch('http://127.0.0.1:3100/salute').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" 2>/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}

case "${1:-}" in
  avvia) dc up -d --build; salute && echo "Scoutly è acceso: https://$(leggi SCOUTLY_DOMINIO)" ;;
  ferma) dc stop ;;
  stato) dc ps; df -h / | tail -1 ;;
  registro) dc logs --tail 200 -f web lavoro ;;
  aggiorna)
    # Una copia prima di toccare il database. Se la versione nuova non risponde si torna a quella di prima.
    "$0" copia
    docker image tag scoutly:adesso scoutly:prima 2>/dev/null || true
    dc build
    dc up -d
    if salute; then docker image prune -f >/dev/null; echo "Aggiornato alla $(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' version.json)."; else
      echo "La versione nuova non risponde: rimetto quella di prima. Guarda ./deploy/scoutly.sh registro"
      docker image tag scoutly:prima scoutly:adesso
      dc up -d --no-build
      exit 1
    fi ;;
  copia)
    # Cifrata con SCOUTLY_CHIAVE: senza il file .env non si apre, quindi tienine una copia fuori dal server.
    mkdir -p "$COPIE"
    SCOUTLY_CHIAVE="$(leggi SCOUTLY_CHIAVE)"; export SCOUTLY_CHIAVE
    file="$COPIE/scoutly-$(date -u +%Y%m%d-%H%M%S).copia"
    dc exec -T db pg_dump -U scoutly -Fc scoutly | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:SCOUTLY_CHIAVE -out "$file.parte"
    mv "$file.parte" "$file"
    chmod 600 "$file"
    # Sul server restano le ultime sette.
    find "$COPIE" -maxdepth 1 -name 'scoutly-*.copia' -type f | sort -r | tail -n +8 | while read -r vecchia; do rm -f -- "$vecchia"; done
    echo "$file" ;;
  ripristina)
    file="${2:-}"
    [ -f "$file" ] || { echo "Dimmi quale copia: ./deploy/scoutly.sh ripristina copie/scoutly-….copia"; exit 1; }
    SCOUTLY_CHIAVE="$(leggi SCOUTLY_CHIAVE)"; export SCOUTLY_CHIAVE
    tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:SCOUTLY_CHIAVE -in "$file" -out "$tmp" || { echo "Non si apre: la copia è di un altro .env, o è rovinata."; exit 1; }
    if [ -t 0 ]; then read -r -p "I dati di adesso vengono sostituiti con quelli di $file. Scrivi «sì» per continuare: " ok; [ "$ok" = "sì" ] || [ "$ok" = "si" ] || exit 1; fi
    dc up -d db
    dc stop web lavoro
    dc exec -T db dropdb -U scoutly --if-exists --force scoutly
    dc exec -T db createdb -U scoutly scoutly
    dc exec -T db pg_restore -U scoutly -d scoutly --no-owner --exit-on-error <"$tmp"
    dc up -d
    salute && echo "Ripristinato da $file" ;;
  *) sed -n '2,3p' "$0"; exit 1 ;;
esac
