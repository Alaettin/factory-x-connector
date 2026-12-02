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
# DNS-Server des Containers fuer die dynamische Weiterleitung in /edr-fetch (IPv6 in Klammern).
resolver=$(awk '/^nameserver/ { print ($2 ~ /:/) ? "[" $2 "]" : $2; exit }' /etc/resolv.conf)
: "${resolver:?kein nameserver in /etc/resolv.conf}"
mkdir -p "$ziel/config"

cat > "$ziel/config/edc-connector-config.json" <<EOF
[
  {
    "connectorName": "${PARTICIPANT_ID##*:}",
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

  # "View data": holt die Daten eines Pull-Transfers serverseitig. Ziel und Token stammen aus der EDR
  # (Management API) und kommen als Kopfzeilen, weil Authorization dem Login gehoert.
  # Erlaubt sind nur Data-Plane-Endpunkte (/api/public...).
  location = /edr-fetch {
    if (\$http_x_edr_endpoint !~ "^https?://[^/?#@]+/api/public(/[^?#]*)?\$") {
      return 400;
    }
    resolver ${resolver} valid=30s;
    proxy_pass \$http_x_edr_endpoint;
    proxy_set_header Authorization \$http_x_edr_authorization;
    proxy_set_header X-Edr-Endpoint "";
    proxy_set_header X-Edr-Authorization "";
    proxy_set_header Cookie "";
    proxy_ssl_server_name on;
    proxy_ssl_verify on;
    proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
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
