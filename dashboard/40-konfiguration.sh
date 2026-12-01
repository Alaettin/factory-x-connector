#!/bin/sh
# Schreibt beim Containerstart Konfiguration, Login und nginx-Server-Block nach /tmp/fx.
# Der Management-Key steht nur im nginx-Block (serverseitig), nie in der Konfiguration fuer den Browser.
set -eu
: "${MANAGEMENT_API_KEY:?MANAGEMENT_API_KEY fehlt}"
: "${PARTICIPANT_ID:?PARTICIPANT_ID fehlt}"
: "${DASHBOARD_HTPASSWD:?DASHBOARD_HTPASSWD fehlt}"
: "${CP_HOST:?CP_HOST fehlt}"
: "${DASHBOARD_URL:?DASHBOARD_URL fehlt}"
: "${PUBLIC_BASE_URL:?PUBLIC_BASE_URL fehlt}"

ziel=/tmp/fx
mkdir -p "$ziel/config"

cat > "$ziel/config/edc-connector-config.json" <<EOF
[
  {
    "connectorName": "Factory-X Connector",
    "managementUrl": "${DASHBOARD_URL}/management",
    "managementApiVersion": "v3",
    "defaultUrl": "${DASHBOARD_URL}/api",
    "protocolUrl": "${PUBLIC_BASE_URL}/api/v1/dsp/2025-1",
    "protocolVersion": "dataspace-protocol-http:2025-1",
    "did": "${PARTICIPANT_ID}"
  }
]
EOF
cp /dashboard/app-config.json "$ziel/config/app-config.json"
printf '/' > "$ziel/config/APP_BASE_HREF.txt"

printf '%s\n' "$DASHBOARD_HTPASSWD" > "$ziel/htpasswd"
chmod 600 "$ziel/htpasswd"

cat > "$ziel/server.conf" <<EOF
server {
  listen 8080;
  root /app;

  auth_basic "Factory-X Connector";
  auth_basic_user_file $ziel/htpasswd;

  location = /healthz {
    auth_basic off;
    default_type text/plain;
    return 200 'ok';
  }

  location /config {
    alias $ziel/config/;
    try_files \$uri\$args \$uri\$args/ =404;
  }

  location /management/ {
    proxy_pass http://${CP_HOST}:8081/management/;
    proxy_set_header X-Api-Key "${MANAGEMENT_API_KEY}";
    proxy_set_header Authorization "";
    proxy_read_timeout 120s;
  }

  location /api/check/ {
    proxy_pass http://${CP_HOST}:8080/api/check/;
    proxy_set_header Authorization "";
  }

  location / {
    alias /app/;
    index index.html;
    try_files \$uri\$args \$uri\$args/ /index.html;
  }
}
EOF
chmod 600 "$ziel/server.conf"
echo "Dashboard-Konfiguration geschrieben"
