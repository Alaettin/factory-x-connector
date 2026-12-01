#!/bin/sh
# Prüft einen laufenden Connector über das Gateway und legt das Testangebot an.
# Aufruf: sh scripts/pruefen.sh [BASIS-URL]   (Standard: PUBLIC_BASE_URL aus .env)
# Der Management-Key kommt aus .env, oder aus der Datei in ENV_FILE (z. B. .env.sliplane).
set -eu
cd "$(dirname "$0")/.."

ENV_FILE="${ENV_FILE:-.env}"
wert() { grep "^$1=" "$ENV_FILE" | cut -d= -f2- | tr -d "'\""; }
BASIS="${1:-$(wert PUBLIC_BASE_URL)}"
KEY="$(wert MANAGEMENT_API_KEY)"
QUERY='{"@context":{"@vocab":"https://w3id.org/edc/v0.0.1/ns/"},"@type":"QuerySpec"}'
fehler=0

pruefe() { # erwarteter Code, Beschreibung, curl-Argumente
  soll="$1"; text="$2"; shift 2
  : > /tmp/fx-antwort
  ist=$(curl -s -o /tmp/fx-antwort -w '%{http_code}' "$@" || true)
  if [ "$ist" = "$soll" ]; then echo "ok   $ist  $text"; else echo "FEHL $ist (soll $soll)  $text: $(head -c 300 /tmp/fx-antwort)"; fehler=1; fi
}

# Kurz nach einem Start kann die Portweiterleitung noch wackeln, daher bis zu fuenf Versuche
versuch=1
until curl -s -o /dev/null --max-time 5 "$BASIS/health"; do
  if [ "$versuch" -ge 5 ]; then
    echo "FEHL Gateway unter $BASIS nicht erreichbar. Laeuft der Connector?"
    exit 1
  fi
  versuch=$((versuch + 1))
  sleep 2
done

pruefe 200 "Gesundheit" "$BASIS/health"
pruefe 200 "DSP-Versionen" "$BASIS/api/v1/dsp/.well-known/dspace-version"
pruefe 401 "Management ohne Key" -X POST -H 'Content-Type: application/json' -d "$QUERY" "$BASIS/management/v3/assets/request"
pruefe 200 "Management mit Key" -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$QUERY" "$BASIS/management/v3/assets/request"
pruefe 401 "Data Plane ohne Token" "$BASIS/api/public/"
pruefe 404 "Interne Pfade gesperrt" "$BASIS/api/check/readiness"
pruefe 200 "Data Plane registriert" -H "X-Api-Key: $KEY" "$BASIS/management/v3/dataplanes"
grep -q '"fx-dataplane"' /tmp/fx-antwort || { echo "FEHL Data Plane fx-dataplane nicht gelistet"; fehler=1; }

# Testangebot anlegen (409 = schon vorhanden)
for teil in asset:assets policy:policydefinitions contractdefinition:contractdefinitions; do
  datei=${teil%%:*}; pfad=${teil#*:}
  code=$(curl -s -o /tmp/fx-antwort -w '%{http_code}' -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' --data-binary "@http/$datei.json" "$BASIS/management/v3/$pfad")
  case "$code" in
    200) echo "ok   200  $datei angelegt" ;;
    409) echo "ok   409  $datei schon vorhanden" ;;
    *) echo "FEHL $code  $datei: $(head -c 300 /tmp/fx-antwort)"; fehler=1 ;;
  esac
done

for teil in assets:Asset policydefinitions:PolicyDefinition contractdefinitions:ContractDefinition; do
  pfad=${teil%%:*}; typ=${teil#*:}
  anzahl=$(curl -s -X POST -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "$QUERY" "$BASIS/management/v3/$pfad/request" | grep -o "\"@type\":\"$typ\"" | wc -l)
  echo "info $pfad: $anzahl"
done

[ "$fehler" = 0 ] && echo "Alles in Ordnung" || { echo "Es gab Fehler"; exit 1; }
