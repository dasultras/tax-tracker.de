FROM caddy:latest

# Write the Caddyfile
RUN echo "" >> /etc/caddy/Caddyfile
RUN cat <<EOM > /etc/caddy/Caddyfile

(handle_expo) {
  bind {\$ADDRESS}
  reverse_proxy * {\$PROXY_HOST}:8081
  tls internal
}

localhost:8443 {
    import handle_expo
}

pc.lokal:8443 {
    import handle_expo
}

EOM

RUN cat /etc/caddy/Caddyfile

EXPOSE 8443
