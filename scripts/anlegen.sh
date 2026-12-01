#!/bin/sh
# Legt alle JSON-Dateien eines Ordners ueber die Management API an.
# Dateien, deren Name mit "contractdefinition" beginnt, gehen an /contractdefinitions,
# Dateien mit "policy" an /policydefinitions, alle anderen an /assets.
# Reihenfolge: erst Assets und Policies, dann Contract Definitions.
# Aufruf: sh scripts/anlegen.sh http/pf-181363 [BASIS-URL]
set -eu
cd "$(dirname "$0")/.."

ordner="${1:?Ordner angeben, z. B. http/pf-181363}"
ENV_FILE="${ENV_FILE:-.env}"   # z. B. ENV_FILE=.env.sliplane
wert() { grep "^$1=" "$ENV_FILE" | cut -d= -f2- | tr -d "'\""; }
BASIS="${2:-$(wert PUBLIC_BASE_URL)}"
KEY="$(wert MANAGEMENT_API_KEY)"
fehler=0

schicke() { # datei pfad
  code=$(curl -s -o /tmp/fx-anlegen -w '%{http_code}' -X POST \
    -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' \
    --data-binary "@$1" "$BASIS/management/v3/$2" || true)
  case "$code" in
    200) echo "ok   200  $(basename "$1") angelegt" ;;
    409) echo "ok   409  $(basename "$1") schon vorhanden" ;;
    *) echo "FEHL $code  $(basename "$1"): $(head -c 300 /tmp/fx-anlegen)"; fehler=1 ;;
  esac
}

for datei in "$ordner"/*.json; do
  case "$(basename "$datei")" in
    contractdefinition*) ;;
    policy*) schicke "$datei" policydefinitions ;;
    *) schicke "$datei" assets ;;
  esac
done
for datei in "$ordner"/contractdefinition*.json; do
  [ -e "$datei" ] && schicke "$datei" contractdefinitions
done

[ "$fehler" = 0 ] && echo "Fertig" || { echo "Es gab Fehler"; exit 1; }
