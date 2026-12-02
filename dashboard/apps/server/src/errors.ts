import type { FastifyError, FastifyInstance } from "fastify";

/**
 * Fehler mit Status, maschinenlesbarer Kennung und englischer Meldung. Die Oberflaeche
 * uebersetzt ueber `code`, nicht ueber den Text.
 */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(400, code, message, details);
export const unauthorized = () => new AppError(401, "nicht-angemeldet", "Not signed in.");
export const notFound = (code: string, message: string) => new AppError(404, code, message);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
export const badGateway = (code: string, message: string, details?: Record<string, unknown>) =>
  new AppError(502, code, message, details);

export function registerErrorHandler(app: FastifyInstance, spaFallback: boolean): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      void reply
        .code(error.statusCode)
        .send({ code: error.code, message: error.message, ...(error.details ?? {}) });
      return;
    }
    const statusCode = error.statusCode ?? 500;
    if (statusCode < 500) {
      void reply
        .code(statusCode)
        .send({ code: error.code ?? "ungueltige-anfrage", message: error.message });
      return;
    }
    request.log.error(error);
    void reply.code(500).send({ code: "serverfehler", message: "Unexpected server error." });
  });

  app.setNotFoundHandler((request, reply) => {
    // Die API antwortet nie mit HTML, auch nicht auf einen Tippfehler im Pfad.
    const gehoertZurAnwendung =
      spaFallback &&
      request.method === "GET" &&
      !request.url.startsWith("/api/") &&
      (request.headers.accept ?? "").includes("text/html");
    if (gehoertZurAnwendung) {
      void reply.header("cache-control", "no-cache").sendFile("index.html");
      return;
    }
    void reply.code(404).send({ code: "route-unbekannt", message: "Unknown route." });
  });
}
