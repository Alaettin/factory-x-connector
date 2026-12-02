import { existsSync } from "node:fs";
import { join, sep } from "node:path";
import fastifyStatic from "@fastify/static";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { installiereAnmeldung } from "./auth.js";
import { ConnectorAblage, connectorRouten } from "./connectoren.js";
import { durchreicheRouten } from "./durchreiche.js";
import type { ServerEnv } from "./env.js";
import { registerErrorHandler } from "./errors.js";

/**
 * CSP fuer die eigene Oberflaeche. Der Browser spricht nur mit diesem Server; jeder
 * Connector und jede Data Plane wird serverseitig angesprochen.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Baut die Instanz, ohne zu lauschen, damit Tests ueber `inject` laufen. */
export async function buildServer(env: ServerEnv, frontendOrdner?: string): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.logLevel,
      redact: ["req.headers.cookie", "req.headers.authorization"],
    },
    // Genau ein vertrauter Sprung (der Rand von Sliplane), nicht `true`: sonst liesse sich
    // die Anmeldegrenze mit einem gefaelschten X-Forwarded-For frei drehen.
    trustProxy: (_adresse, sprung) => sprung < 1,
    bodyLimit: 2 * 1024 * 1024,
  });

  const hatFrontend =
    frontendOrdner !== undefined && existsSync(join(frontendOrdner, "index.html"));
  registerErrorHandler(app, hatFrontend);

  app.addHook("onSend", (_req, reply, nutzlast, fertig) => {
    void reply.header("content-security-policy", CSP);
    void reply.header("x-frame-options", "DENY");
    void reply.header("x-content-type-options", "nosniff");
    void reply.header("referrer-policy", "no-referrer");
    if (env.production) void reply.header("strict-transport-security", "max-age=31536000");
    fertig(null, nutzlast);
  });

  // `hook: preHandler`, damit die Grenze nach dem Parsen greift; gilt nur, wo sie dransteht.
  await app.register(rateLimit, { global: false, hook: "preHandler" });
  await installiereAnmeldung(app, env);

  app.get("/healthz", async () => ({ ok: true }));

  const ablage = new ConnectorAblage(env);
  connectorRouten(app, ablage);
  durchreicheRouten(app, ablage);

  if (hatFrontend) {
    await app.register(fastifyStatic, {
      root: frontendOrdner,
      maxAge: 0,
      setHeaders: (antwort, pfad) => {
        // Vite haengt an jede Datei unter /assets einen Inhaltshash; index.html nie cachen.
        if (pfad.includes(`${sep}assets${sep}`)) {
          void antwort.header("cache-control", "public, max-age=31536000, immutable");
        } else {
          void antwort.header("cache-control", "no-cache");
        }
      },
    });
  } else {
    app.log.info("kein gebautes Frontend gefunden, Server laeuft als reine API");
  }

  return app;
}
