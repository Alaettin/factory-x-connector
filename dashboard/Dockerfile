# syntax=docker/dockerfile:1

# Factory-X Dashboard: React-Oberflaeche plus Fastify-Server in einem Dienst.
# Aufbau nach der NAMUR-App (nhv2026/docker/Dockerfile), ohne native Module.
FROM node:22-bookworm-slim AS base
# pnpm fest statt ueber Corepack: dessen Rueckfrage haelt einen unbeaufsichtigten Bau an.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN npm install -g pnpm@10.30.3
WORKDIR /app

# --- Bau ---
FROM base AS bau
# Erst die Manifeste, dann installieren: eine Codeaenderung entwertet so nicht die Installation.
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
  pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps ./apps
RUN pnpm --filter @fx-dashboard/web build && pnpm --filter @fx-dashboard/server build

# --- Laufzeit ---
FROM base AS laufzeit
ENV NODE_ENV=production
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --prod --filter @fx-dashboard/server
COPY --from=bau /app/apps/server/dist ./apps/server/dist
# index.ts sucht die Oberflaeche genau eine Ebene ueber apps/server.
COPY --from=bau /app/apps/web/dist ./apps/web/dist

# Weitere Connectoren liegen in /data. Ein leer angelegtes Volume erbt diese Rechte.
RUN mkdir -p /data && chown -R node:node /data
ENV DATA_DIR=/data PORT=8080

EXPOSE 8080
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/server/dist/index.js"]
