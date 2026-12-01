#!/bin/sh
# Schreibt beim Containerstart die Konfiguration des Dashboards aus Umgebungsvariablen.
# Der Management-Key steht dadurch nie in einer Datei im Repo.
set -eu
: "${MANAGEMENT_API_KEY:?MANAGEMENT_API_KEY fehlt}"
: "${PARTICIPANT_ID:?PARTICIPANT_ID fehlt}"
: "${DASHBOARD_URL:=http://localhost:8090}"

# Das Image laeuft ohne root-Rechte, /app ist schreibgeschuetzt; nginx liefert /config aus /tmp/config
ziel=/tmp/config
mkdir -p "$ziel"
cat > "$ziel/edc-connector-config.json" <<EOF
[
  {
    "connectorName": "Factory-X Connector (lokal)",
    "managementUrl": "${DASHBOARD_URL}/management",
    "managementApiVersion": "v3",
    "defaultUrl": "${DASHBOARD_URL}/api",
    "protocolUrl": "http://fx-controlplane:8084/api/v1/dsp/2025-1",
    "protocolVersion": "dataspace-protocol-http:2025-1",
    "did": "${PARTICIPANT_ID}",
    "authorization": { "key": "X-Api-Key", "value": "${MANAGEMENT_API_KEY}" }
  }
]
EOF

cp /dashboard/app-config.json "$ziel/app-config.json"
printf '/' > "$ziel/APP_BASE_HREF.txt"
chmod 600 "$ziel/edc-connector-config.json" 2>/dev/null || true
echo "Dashboard-Konfiguration geschrieben"
