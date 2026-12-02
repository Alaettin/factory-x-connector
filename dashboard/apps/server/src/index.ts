import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildServer } from "./app.js";
import { WORKSPACE_WURZEL, readEnv } from "./env.js";

/**
 * Einstiegspunkt: Umgebung lesen, Server bauen, lauschen.
 *
 * Lokal ohne Container liegt die Umgebung in `dashboard/.env.local` (nicht versioniert); im
 * Container kommt sie von aussen.
 */
try {
  process.loadEnvFile(join(WORKSPACE_WURZEL, ".env.local"));
} catch {
  // absichtlich still
}

(globalThis as Record<string, unknown>)["__APP_VERSION__"] ??= "dev";

const env = readEnv();
const frontendOrdner = fileURLToPath(new URL("../../web/dist", import.meta.url));
const app = await buildServer(env, frontendOrdner);

app.listen({ port: env.port, host: env.host }).catch((err: unknown) => {
  app.log.error(err);
  process.exit(1);
});
