import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Wurzel des Dashboard-Workspaces, an dieser Datei verankert statt am Arbeitsverzeichnis.
 * `src/env.ts` und das gebuendelte `dist/index.js` liegen gleich tief unter `apps/server`.
 */
export const WORKSPACE_WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** Der Connector, mit dem das Dashboard ausgeliefert wird. Kommt aus der Umgebung. */
export interface StandardConnector {
  readonly name: string;
  readonly managementUrl: string;
  readonly defaultUrl: string;
  readonly protocolUrl: string;
  readonly protocolVersion: string;
  readonly did: string;
  readonly apiKey: string;
}

export interface ServerEnv {
  readonly port: number;
  readonly host: string;
  readonly logLevel: string;
  readonly production: boolean;
  readonly dataDir: string;
  readonly benutzer: string;
  readonly passwort: string;
  readonly sessionSecret: string;
  readonly sessionTtlMs: number;
  readonly standard: StandardConnector;
}

export class ConfigError extends Error {}

function pflicht(quelle: NodeJS.ProcessEnv, name: string): string {
  const wert = quelle[name];
  if (wert === undefined || wert.trim() === "") {
    throw new ConfigError(`${name} fehlt. Ohne diesen Wert startet das Dashboard nicht.`);
  }
  return wert.trim();
}

function ohneSchraegstrich(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * Liest und prueft die Umgebung. Fehlt ein Pflichtwert, bricht der **Start** ab und nicht
 * erst die erste Anfrage.
 */
export function readEnv(quelle: NodeJS.ProcessEnv = process.env): ServerEnv {
  const sessionSecret = pflicht(quelle, "SESSION_SECRET");
  if (sessionSecret.length < 32) {
    throw new ConfigError("SESSION_SECRET muss mindestens 32 Zeichen haben.");
  }

  const cpHost = pflicht(quelle, "CP_HOST");
  const did = pflicht(quelle, "PARTICIPANT_ID");
  const publicBaseUrl = ohneSchraegstrich(pflicht(quelle, "PUBLIC_BASE_URL"));

  return {
    port: Number(quelle["PORT"] ?? "8080"),
    host: quelle["HOST"] ?? "0.0.0.0",
    logLevel: quelle["LOG_LEVEL"] ?? "info",
    production: quelle["NODE_ENV"] === "production",
    dataDir: resolve(WORKSPACE_WURZEL, quelle["DATA_DIR"] ?? "./data"),
    benutzer: pflicht(quelle, "DASHBOARD_USER").toLowerCase(),
    passwort: pflicht(quelle, "DASHBOARD_PASSWORD"),
    sessionSecret,
    sessionTtlMs: 12 * 60 * 60 * 1000,
    standard: {
      // Der letzte Teil der DID ist der lesbare Name, etwa `participant-g-01`.
      name: did.split(":").at(-1) ?? did,
      managementUrl: ohneSchraegstrich(
        quelle["CP_MANAGEMENT_URL"] ?? `http://${cpHost}:8081/management`,
      ),
      defaultUrl: ohneSchraegstrich(quelle["CP_DEFAULT_URL"] ?? `http://${cpHost}:8080/api`),
      protocolUrl: `${publicBaseUrl}/api/v1/dsp/2025-1`,
      protocolVersion: "dataspace-protocol-http:2025-1",
      did,
      apiKey: pflicht(quelle, "MANAGEMENT_API_KEY"),
    },
  };
}
