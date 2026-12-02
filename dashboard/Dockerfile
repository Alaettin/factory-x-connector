# Stufe 1: DataDashboard aus dem Quellcode bauen, mit unseren Ersatzdateien fuer die Contracts-Seite.
# Upstream-Update: DASHBOARD_TAG und Basis-Image unten anheben, Dateien in anpassung/ abgleichen.
FROM node:22-alpine AS bau
ARG DASHBOARD_TAG=v0.7.0
WORKDIR /src
RUN wget -qO- "https://github.com/eclipse-edc/DataDashboard/archive/refs/tags/${DASHBOARD_TAG}.tar.gz" \
  | tar -xz --strip-components=1
# --ignore-scripts: husky (prepare) braucht ein .git, das im Archiv fehlt.
RUN npm ci --ignore-scripts
COPY anpassung/ /src/
RUN npm run lib-build -- --configuration production && npm run build -- --configuration production

# Stufe 2: nginx-Laufzeit aus dem offiziellen Image, /app durch den eigenen Build ersetzt.
FROM ghcr.io/eclipse-edc/data-dashboard:0.7.0

# Axon Design: eigenes Stylesheet nach den Dashboard-Styles einhaengen (beim Bauen, /app ist
# zur Laufzeit schreibgeschuetzt) und den Seitentitel setzen.
USER root
RUN rm -rf /app && mkdir /app
COPY --from=bau /src/dist/data-dashboard/browser/ /app/
COPY axon/ /app/axon/
RUN sed -i 's#</head>#<link rel="stylesheet" href="/axon/axon.css"></head>#' /app/index.html \
 && sed -i 's#<title>[^<]*</title>#<title>Factory-X Connector</title>#' /app/index.html \
 && grep -q 'axon/axon.css' /app/index.html
USER 101

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 40-konfiguration.sh /docker-entrypoint.d/40-konfiguration.sh
COPY app-config.json /dashboard/app-config.json
EXPOSE 8080
