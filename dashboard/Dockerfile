FROM ghcr.io/eclipse-edc/data-dashboard:0.7.0
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 40-konfiguration.sh /docker-entrypoint.d/40-konfiguration.sh
COPY app-config.json /dashboard/app-config.json
EXPOSE 8080
