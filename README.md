# Factory-X Connector

Factory-X EDC Connector (Control Plane, Data Plane, PostgreSQL, Vault) ohne Kubernetes.
Die Umgebungsvariablen folgen dem Helm-Chart
[`charts/factoryx-connector`](https://github.com/factory-x-contributions/factoryx-edc/tree/0.3.0/charts/factoryx-connector)
(Version 0.3.0, umschaltbar über `FX_VERSION`).

## Aufbau

| Dienst | Quelle | Aufgabe |
|---|---|---|
| `fx-gateway` | `gateway/` (Caddy) | einziger öffentlicher Port, leitet nach Pfad weiter |
| `fx-controlplane` | GHCR-Image | Control Plane |
| `fx-dataplane` | GHCR-Image | Data Plane |
| `fx-vault` | `vault/` | Vault im Dev-Modus, sät Geheimnisse bei jedem Start aus der Umgebung |
| `fx-postgres` | `postgres:16-alpine` | gemeinsame Datenbank `edc` |

Gateway-Pfade:

| Pfad | Ziel |
|---|---|
| `/api/v1/dsp/*` | Control Plane, DSP (für Gegenstellen) |
| `/management/*` | Control Plane, Management API (Header `X-Api-Key`) |
| `/api/public/*` | Data Plane, öffentlicher Endpunkt |
| `/health` | Readiness der Control Plane |

Alles andere beantwortet das Gateway mit 404.

## Lokal starten

Doppelklick auf `start.bat`: startet bei Bedarf Docker Desktop, legt `.env` an, baut und
startet die Container und wartet, bis das Gateway antwortet. Doppelklick auf `pruefen.bat`
führt `scripts/pruefen.sh` über Git Bash aus (Prüfungen plus offene Policy).

Von Hand:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\einrichten.ps1   # legt .env an, erzeugt Schlüssel
docker compose up -d --build
sh scripts/pruefen.sh                                             # Prüfungen plus offene Policy
```

Gateway: http://localhost:8080. Die Teilnehmeridentität in `.env` ist ein Platzhalter, bis
DID und STS-Zugang vorliegen. Katalog, Vertrag und Transfer mit einer Gegenstelle gehen erst
mit echter Identität und öffentlicher Adresse.

## Eigene Assets anlegen

Je Angebot einen Ordner unter `http/` mit einer JSON-Datei pro Asset und einer
`contractdefinition.json`, dann:

```
sh scripts/anlegen.sh http/wika-demo
```

200 heißt angelegt, 409 schon vorhanden. Beispiel `http/wika-demo`: die ganze Instanz
`https://viewer-wika.aas.neoception.dev` als ein Asset mit `proxyPath` und
`proxyQueryParams`. Der Consumer hängt Pfad und Query an den Endpunkt seiner EDR an
(`<endpoint>/health`, `<endpoint>/shells?limit=5`), die Data Plane reicht beides an die
`baseUrl` weiter; Methode und Body nicht (nur GET). `http/pf-test` ist gleich aufgebaut
für `https://pf.test.dti.neoception.dev` (alle P+F-Artikel der Instanz, z. B.
`<endpoint>/submodels/<base64url>`). Eine vertippte Asset- oder Policy-ID wird nicht
abgelehnt, das Angebot fehlt dann still im Katalog.

Abruf mit Pfad testen (Katalog, Vertrag, Transfer, Daten, gegen den Connector selbst):

```
python -I scripts/ende_zu_ende.py .env.sliplane https://fx-gateway.sliplane.app wika-demo --pfad "/health?probe=1"
```

## Sliplane

Je Compose-Dienst ein Sliplane-Dienst auf demselben Server. Nur `fx-gateway` ist öffentlich,
die anderen sind privat und über `<name>.internal` erreichbar (`CP_HOST`, `DP_HOST`,
`VAULT_HOST`, `DB_HOST`). `PUBLIC_BASE_URL` ist die HTTPS-Adresse des Gateways.
Geheimnisse nur als Secret-Variablen bei Sliplane, nie im Repo.

## Dashboard

Eigene Oberfläche in `dashboard/` (React + Fastify, Design der NAMUR-App), ein Dienst
`fx-dashboard`. Anmeldung mit `DASHBOARD_USER` und `DASHBOARD_PASSWORD`, Sitzungscookie
signiert mit `SESSION_SECRET`. Der Management-Key und der Datenabruf über die EDR bleiben auf
dem Server. Weitere Connectoren (Einstellungen) liegen auf dem Volume unter `/data`.

```
docker compose --profile ui up -d --build fx-dashboard    # http://localhost:8090
cd dashboard && pnpm install && pnpm test                 # Server- und Web-Tests
npx playwright test                                       # Abnahme gegen den laufenden Stack
```
