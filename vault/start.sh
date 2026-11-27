#!/bin/sh
# Vault im Dev-Modus (Speicher im RAM, kein Unseal) und Aussaat der Geheimnisse
# aus Umgebungsvariablen. Jeder Neustart sät neu, dadurch ist der Dienst zustandslos.
set -eu

: "${VAULT_TOKEN:?VAULT_TOKEN fehlt}"
: "${STS_SECRET_ALIAS:?STS_SECRET_ALIAS fehlt}"
: "${STS_CLIENT_SECRET:?STS_CLIENT_SECRET fehlt}"
: "${DP_PRIVATE_KEY_ALIAS:?DP_PRIVATE_KEY_ALIAS fehlt}"
: "${DP_PUBLIC_KEY_ALIAS:?DP_PUBLIC_KEY_ALIAS fehlt}"
: "${DP_PRIVATE_KEY_B64:?DP_PRIVATE_KEY_B64 fehlt}"
: "${DP_PUBLIC_KEY_B64:?DP_PUBLIC_KEY_B64 fehlt}"

rm -f /tmp/ausgesaet

vault server -dev \
  -dev-listen-address=0.0.0.0:8200 \
  -dev-root-token-id="$VAULT_TOKEN" &
server=$!

export VAULT_ADDR=http://127.0.0.1:8200
i=0
until vault status >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 60 ]; then
    echo "Vault startet nicht" >&2
    exit 1
  fi
  sleep 1
done

vault kv put -mount=secret "$STS_SECRET_ALIAS" content="$STS_CLIENT_SECRET" >/dev/null

printf '%s' "$DP_PRIVATE_KEY_B64" | base64 -d > /tmp/privat.pem
printf '%s' "$DP_PUBLIC_KEY_B64" | base64 -d > /tmp/oeffentlich.pem
vault kv put -mount=secret "$DP_PRIVATE_KEY_ALIAS" content=@/tmp/privat.pem >/dev/null
vault kv put -mount=secret "$DP_PUBLIC_KEY_ALIAS" content=@/tmp/oeffentlich.pem >/dev/null
rm -f /tmp/privat.pem /tmp/oeffentlich.pem

echo "Ausgesät: $STS_SECRET_ALIAS, $DP_PRIVATE_KEY_ALIAS, $DP_PUBLIC_KEY_ALIAS"
touch /tmp/ausgesaet

wait "$server"
