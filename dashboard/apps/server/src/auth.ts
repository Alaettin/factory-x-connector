import { createHash, timingSafeEqual } from "node:crypto";
import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ServerEnv } from "./env.js";
import { AppError, unauthorized } from "./errors.js";

/**
 * Ein Konto aus der Umgebung, Sitzung als signiertes httpOnly-Cookie.
 *
 * Das Dashboard hat genau einen Zugang (wie zuvor die Basic Auth). Eine Nutzerverwaltung
 * waere eine eigene Funktion, die niemand bestellt hat.
 */

export const SESSION_COOKIE = "fx_sitzung";

interface SessionPayload {
  readonly sub: string;
  readonly exp: number;
}

declare module "fastify" {
  interface FastifyInstance {
    verlangeAnmeldung: (req: FastifyRequest) => Promise<void>;
  }
}

/** Vergleich in konstanter Zeit, auch bei verschieden langen Werten. */
function gleich(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

/**
 * `secure` haengt an der tatsaechlichen Verbindung, nicht an NODE_ENV: lokal laeuft das
 * Dashboard ueber http, und ein Secure-Cookie wuerde dort still verworfen.
 */
function setzeSitzung(req: FastifyRequest, reply: FastifyReply, env: ServerEnv): void {
  const payload: SessionPayload = { sub: env.benutzer, exp: Date.now() + env.sessionTtlMs };
  const wert = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  void reply.setCookie(SESSION_COOKIE, wert, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: req.protocol === "https",
    signed: true,
    maxAge: Math.floor(env.sessionTtlMs / 1000),
  });
}

function leseSitzung(req: FastifyRequest, env: ServerEnv): SessionPayload | null {
  const roh = req.cookies[SESSION_COOKIE];
  if (roh === undefined) return null;
  const entpackt = req.unsignCookie(roh);
  if (!entpackt.valid || entpackt.value === null) return null;
  try {
    const p = JSON.parse(Buffer.from(entpackt.value, "base64url").toString("utf8")) as Partial<
      SessionPayload
    >;
    if (typeof p.sub !== "string" || typeof p.exp !== "number") return null;
    if (p.exp <= Date.now()) return null;
    // Wechselt der Zugang in der Umgebung, sind alte Sitzungen ungueltig.
    if (p.sub !== env.benutzer) return null;
    return { sub: p.sub, exp: p.exp };
  } catch {
    return null;
  }
}

export async function installiereAnmeldung(app: FastifyInstance, env: ServerEnv): Promise<void> {
  await app.register(cookie, { secret: env.sessionSecret });

  app.decorate("verlangeAnmeldung", async function (req: FastifyRequest) {
    if (leseSitzung(req, env) === null) throw unauthorized();
    return Promise.resolve();
  });

  app.post(
    "/api/auth/anmelden",
    {
      // Zehn Versuche je IP in 15 Minuten. `hook: preHandler` ist am Plugin gesetzt.
      config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
      schema: {
        body: {
          type: "object",
          required: ["email", "passwort"],
          properties: {
            email: { type: "string", maxLength: 320 },
            passwort: { type: "string", maxLength: 1024 },
          },
        },
      },
    },
    async (req, reply) => {
      const { email, passwort } = req.body as { email: string; passwort: string };
      // Beide Vergleiche laufen immer, damit die Antwortzeit nichts verraet.
      const nutzerStimmt = gleich(email.trim().toLowerCase(), env.benutzer);
      const passwortStimmt = gleich(passwort, env.passwort);
      if (!(nutzerStimmt && passwortStimmt)) {
        throw new AppError(401, "anmeldung-falsch", "Email or password is wrong.");
      }
      setzeSitzung(req, reply, env);
      return { name: env.benutzer };
    },
  );

  app.post("/api/auth/abmelden", async (req, reply) => {
    void reply.clearCookie(SESSION_COOKIE, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: req.protocol === "https",
    });
    return reply.code(204).send();
  });

  app.get("/api/auth/ich", async (req) => {
    await app.verlangeAnmeldung(req);
    return { name: env.benutzer, version: __APP_VERSION__ };
  });
}
