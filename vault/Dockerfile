FROM hashicorp/vault:1.20
COPY start.sh /start.sh
RUN chmod +x /start.sh
ENV SKIP_SETCAP=true
EXPOSE 8200
ENTRYPOINT ["/start.sh"]
