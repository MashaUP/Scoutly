#!/usr/bin/env bash
# Prima installazione su una macchina Ubuntu 24.04 appena creata (Oracle o Azure). Si può rilanciare: non rifà quello che c'è già.
# Prima di partire: un dominio che punta a questa macchina e il Client ID di Google (docs/RELEASE.md).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
dice() { printf '\n▸ %s\n' "$1"; }
chiedi() { local r=""; while [ -z "$r" ]; do read -r -p "$1: " r; done; printf '%s' "$r"; }

[ "$(uname -s)" = Linux ] || { echo "Questo script serve sul server. Sul tuo computer usa Avvia-Scoutly."; exit 1; }

dice "Programmi"
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  sudo apt-get update -q
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker.io docker-compose-v2
fi
sudo systemctl enable --now docker >/dev/null
if ! docker info >/dev/null 2>&1; then
  sudo usermod -aG docker "$USER"
  echo "Ti ho aggiunto al gruppo «docker». Esci dalla macchina, rientra e rilancia ./deploy/installa.sh"
  exit 0
fi

dice "Memoria"
# Con un solo gigabyte la costruzione dell'interfaccia non ci sta: due giga di memoria di scambio bastano.
if [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 2500 ] && [ "$(swapon --noheadings | wc -l)" -eq 0 ]; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

dice "Porte 80 e 443"
# Le macchine Oracle hanno un firewall dentro la macchina, oltre a quello nella console.
if sudo iptables -C INPUT -j REJECT --reject-with icmp-host-prohibited 2>/dev/null; then
  n="$(sudo iptables -L INPUT --line-numbers -n | awk '/REJECT/ {print $1; exit}')"
  for p in tcp:80 tcp:443 udp:443; do
    sudo iptables -C INPUT -p "${p%%:*}" --dport "${p##*:}" -j ACCEPT 2>/dev/null || sudo iptables -I INPUT "$n" -p "${p%%:*}" --dport "${p##*:}" -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null && sudo netfilter-persistent save >/dev/null 2>&1
fi

if [ ! -f .env ]; then
  dice "Configurazione"
  dominio="$(chiedi "Dominio, senza https:// (es. scoutly.duckdns.org)")"
  gestori="$(chiedi "La tua email Google: chi entra con questa vede «Gestione»")"
  google_id="$(chiedi "Client ID di Google")"
  google_segreto="$(chiedi "Client secret di Google")"
  umask 077
  cat >.env <<FINE
SCOUTLY_MODO=server
SCOUTLY_DOMINIO=${dominio#https://}
SCOUTLY_GESTORI=$gestori
SCOUTLY_CONTATTO=$gestori
SCOUTLY_CHIAVE=$(openssl rand -base64 32)
DB_PASSWORD=$(openssl rand -hex 24)
GOOGLE_CLIENT_ID=$google_id
GOOGLE_CLIENT_SECRET=$google_segreto
TELEGRAM_TOKEN=
GMAIL_INDIRIZZO=
GMAIL_PASSWORD=
VINTED_INTERVALLO_SEC=30
VINTED_PAGINE_GIORNO=1000
FINE
  umask 022
fi
getent hosts "$(sed -n 's/^SCOUTLY_DOMINIO=//p' .env)" >/dev/null || echo "Attenzione: il dominio non risponde ancora. Fallo puntare all'indirizzo pubblico di questa macchina."

dice "Costruzione e avvio: la prima volta ci vuole qualche minuto"
./deploy/scoutly.sh avvia

dice "Copia ogni notte"
printf 'SHELL=/bin/bash\n30 3 * * * %s cd %q && ./deploy/scoutly.sh copia >/dev/null\n' "$USER" "$PWD" | sudo tee /etc/cron.d/scoutly >/dev/null

cat <<'FINE'

Fatto. Tre cose da fare adesso:
  1. Salva il file .env nel tuo gestore di password: senza, le copie non si aprono.
  2. Entra nella pagina con la tua email e apri Impostazioni > Gestione: bot di Telegram e posta.
  3. Prova la lettura di Vinted da questa macchina: ./deploy/prova-vinted.sh terrorscape
FINE
