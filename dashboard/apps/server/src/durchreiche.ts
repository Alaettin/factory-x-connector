import type { FastifyInstance, FastifyRequest } from "fastify";
import { authKopfzeilen, type ConnectorAblage, type Connector } from "./connectoren.js";
import { badGateway, badRequest, notFound } from "./errors.js";

/**
 * Die Management API des gewaehlten Connectors, mit dem Schluessel **vom Server**.
 *
 * Der Browser schickt nur seine Sitzung; der API-Key wird hier gesetzt und taucht in
 * keiner Antwort an den Browser auf. Das ersetzt die nginx-Route `/management/` des alten
 * Dashboards.
 */

const ZEITLIMIT_MS = 120_000;
/** Groesste Antwort, die "Daten ansehen" holt. Mehr laedt niemand sinnvoll in ein Fenster. */
export const MAX_DATEN_BYTES = 25 * 1024 * 1024;

/**
 * Erlaubte Ziele fuer den Datenabruf: nur der oeffentliche Pfad einer Data Plane.
 *
 * Der Endpunkt steht in der EDR und kommt damit **vom Partner**. Ohne diese Grenze waere die
 * Route ein offener Weiterleiter in das eigene Netz: ein boeswilliger Anbieter traegt
 * `http://fx-controlplane.internal:8081/management/...` ein und liest ueber uns die eigene
 * Management API. Userinfo (`user@host`) ist verboten, weil sie die Pruefung des Hosts
 * taeuschen kann.
 */
export const ERLAUBTER_ENDPUNKT = /^https?:\/\/[^/?#@]+\/api\/public(\/[^?#]*)?$/;

function connectorOder404(ablage: ConnectorAblage, id: string): Connector {
  const c = ablage.finde(id);
  if (c === null) throw notFound("connector-unbekannt", "Unknown connector.");
  return c;
}

/**
 * Das Ziel unter der Management-URL des Connectors.
 *
 * **Geprueft wird die aufgeloeste Adresse, nicht der rohe Pfad.** `%2E%2E` sieht im Pfad
 * harmlos aus, `fetch` normalisiert es aber zu `..` und landet eine Ebene hoeher. Erst
 * `new URL` rechnet genauso wie `fetch`, also wird dessen Ergebnis verglichen.
 */
function zielAdresse(c: Connector, req: FastifyRequest): string {
  const params = req.params as { "*"?: string };
  const rest = params["*"] ?? "";
  const frage = req.url.indexOf("?");
  const ziel = new URL(`${c.managementUrl}/${rest}${frage >= 0 ? req.url.slice(frage) : ""}`);
  const basis = new URL(c.managementUrl);
  if (ziel.origin !== basis.origin || !ziel.pathname.startsWith(`${basis.pathname}/`)) {
    throw badRequest("pfad-ungueltig", "Invalid path.");
  }
  return ziel.toString();
}

export function durchreicheRouten(app: FastifyInstance, ablage: ConnectorAblage): void {
  const geschuetzt = {
    onRequest: (req: FastifyRequest) => app.verlangeAnmeldung(req),
  };

  app.route({
    method: ["GET", "POST", "PUT", "DELETE"],
    url: "/api/c/:id/management/*",
    ...geschuetzt,
    handler: async (req, reply) => {
      const { id } = req.params as { id: string };
      const c = connectorOder404(ablage, id);
      const ziel = zielAdresse(c, req);

      const hatKoerper = req.method === "POST" || req.method === "PUT";
      let antwort: Response;
      try {
        antwort = await fetch(ziel, {
          method: req.method,
          headers: {
            accept: "application/json",
            ...(hatKoerper ? { "content-type": "application/json" } : {}),
            ...authKopfzeilen(c),
          },
          body: hatKoerper ? JSON.stringify(req.body ?? {}) : null,
          signal: AbortSignal.timeout(ZEITLIMIT_MS),
        });
      } catch (e) {
        throw badGateway("connector-nicht-erreichbar", "The connector did not answer.", {
          ursache: e instanceof Error ? e.message : String(e),
        });
      }

      const text = await antwort.text();
      void reply.code(antwort.status);
      const typ = antwort.headers.get("content-type");
      if (typ !== null) void reply.header("content-type", typ);
      return reply.send(text);
    },
  });

  /**
   * "Daten ansehen": EDR des Transfers holen (mit Selbsterneuerung abgelaufener Tokens),
   * dann den Endpunkt der Data Plane mit dem Token abrufen.
   */
  app.get("/api/c/:id/daten/:transferId", geschuetzt, async (req, reply) => {
    const { id, transferId } = req.params as { id: string; transferId: string };
    const c = connectorOder404(ablage, id);
    const start = Date.now();

    let edr: Record<string, unknown>;
    try {
      const a = await fetch(
        `${c.managementUrl}/v3/edrs/${encodeURIComponent(transferId)}/dataaddress?auto_refresh=true`,
        {
          headers: { accept: "application/json", ...authKopfzeilen(c) },
          signal: AbortSignal.timeout(ZEITLIMIT_MS),
        },
      );
      const text = await a.text();
      if (!a.ok) {
        throw badGateway("edr-fehlt", "The connector returned no EDR for this transfer.", {
          status: a.status,
          antwort: text.slice(0, 2000),
        });
      }
      edr = JSON.parse(text) as Record<string, unknown>;
    } catch (e) {
      if (e instanceof Error && e.name === "AppError") throw e;
      throw badGateway("connector-nicht-erreichbar", "The connector did not answer.", {
        ursache: e instanceof Error ? e.message : String(e),
      });
    }

    const endpunkt = edr["endpoint"] ?? edr["edc:endpoint"];
    const token = edr["authorization"] ?? edr["edc:authorization"];
    if (typeof endpunkt !== "string" || typeof token !== "string") {
      throw badGateway("edr-unvollstaendig", "The EDR has no endpoint or token.");
    }
    if (!ERLAUBTER_ENDPUNKT.test(endpunkt)) {
      throw badRequest("endpunkt-verboten", "The data endpoint is not a data plane /api/public path.", {
        endpunkt,
      });
    }

    let daten: Response;
    try {
      daten = await fetch(endpunkt, {
        headers: { authorization: token },
        redirect: "error",
        signal: AbortSignal.timeout(ZEITLIMIT_MS),
      });
    } catch (e) {
      throw badGateway("datenquelle-nicht-erreichbar", "The data plane did not answer.", {
        endpunkt,
        ursache: e instanceof Error ? e.message : String(e),
      });
    }

    const puffer = Buffer.from(await daten.arrayBuffer());
    if (puffer.length > MAX_DATEN_BYTES) {
      throw badGateway("daten-zu-gross", "The response is larger than 25 MB.", {
        bytes: puffer.length,
      });
    }
    if (!daten.ok) {
      throw badGateway("datenquelle-fehler", `The data plane answered ${String(daten.status)}.`, {
        status: daten.status,
        endpunkt,
        antwort: puffer.toString("utf8").slice(0, 2000),
      });
    }

    void reply.header("content-type", daten.headers.get("content-type") ?? "application/octet-stream");
    void reply.header("x-fx-dauer-ms", String(Date.now() - start));
    void reply.header("x-fx-endpunkt", endpunkt);
    return reply.send(puffer);
  });
}
