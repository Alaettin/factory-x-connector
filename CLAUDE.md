# Factory-X Connector

Betrieb des Factory-X EDC Connectors 0.3.0 (Control Plane, Data Plane, PostgreSQL, Vault) hinter
einem Caddy-Gateway, lokal per Docker Compose und auf Sliplane, plus eigenes Dashboard. Zweck,
Onboarding und Abläufe stehen in der Outline-Akte `17 Factory-X Connector`; der README beschreibt
Anlegen von Assets und Sliplane-Aufbau.

**Das Repo ist öffentlich** (`Alaettin/factory-x-connector`).

## Aufbau

| Ort | Inhalt |
|---|---|
| `docker-compose.yml` | Stack: Control Plane, Data Plane, PostgreSQL 16, Vault, Gateway, Dashboard (Profil `ui`) |
| `gateway/Caddyfile` | einziger öffentlicher Eingang, Routing auf die internen Dienste |
| `vault/` | Dev-Vault mit Startskript |
| `http/` | Asset- und Policy-Definitionen (`wika-demo`, `pf-test`, `policy.json`) |
| `scripts/` | `pruefen.sh`, `anlegen.sh`, `einrichten.ps1` (Geheimnisse in `.env`), `ende_zu_ende.py` |
| `dashboard/` | pnpm-Monorepo: `apps/server` (Fastify 5), `apps/web` (React 19, Vite, Tailwind 4), `e2e/` |

## Harte Regeln

1. **Zugangsdaten (DID, STS-Secret, Keys) nie ins Repo oder in den Chat.** Lokal nur `.env`,
   für Sliplane `.env.sliplane`, dort als Secret-Variablen. Beide sind in `.gitignore`.
2. **Eine vertippte Asset- oder Policy-ID wird nicht abgelehnt**, das Angebot fehlt dann still im
   Katalog. Nach dem Anlegen immer den Katalog prüfen.
3. Der Issuer liefert bei `Accept: */*` ein JWT, das die Runtime nicht lesen kann: nur
   `application/json` anfragen (Kommentar in `docker-compose.yml`).
4. Die Images bringen einen OpenTelemetry-Agenten mit, er bleibt per `OTEL_JAVAAGENT_ENABLED=false` aus.
5. Datenabruf im Dashboard bleibt serverseitig; der Browser direkt am Connector scheitert an CORS.
6. Push nur auf ausdrückliche Ansage.

## Befehle

```
start.bat                                   # Docker Desktop starten, .env anlegen, Stack bauen, auf /health warten
pruefen.bat                                 # scripts/pruefen.sh: Health, Management, Data Plane, Policy
docker compose up -d --build                # Stack ohne Dashboard, Gateway auf 127.0.0.1:8080
docker compose --profile ui up -d --build fx-dashboard   # Dashboard auf 127.0.0.1:8090
sh scripts/anlegen.sh http/wika-demo        # Asset samt Policy und Vertrag anlegen
python -I scripts/ende_zu_ende.py .env.sliplane https://fx-gateway.sliplane.app wika-demo --pfad "/health?probe=1"
cd dashboard && pnpm install && pnpm test   # Server- und Web-Tests
cd dashboard && npx playwright test         # Abnahme gegen den laufenden lokalen Stack
```

## Deployment

Sliplane, Projekt `factory-x`: je Compose-Dienst ein Sliplane-Dienst auf demselben Server, nur
`fx-gateway` öffentlich (`https://fx-gateway.sliplane.app`), die übrigen über `<name>.internal`.
Dashboard: `https://fx-dashboard.sliplane.app`, Healthcheck `/healthz`. Nach jedem Deploy
`ende_zu_ende.py` gegen das Gateway laufen lassen.
