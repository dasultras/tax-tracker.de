FROM debian:latest AS downloader

RUN apt-get update && apt-get install -y curl
WORKDIR /download
RUN curl -o Caddyfile https://raw.githubusercontent.com/DasULTRAS/tax-tracker/main/.devcontainer/Caddyfile?token=GHSAT0AAAAAACRNT3QVSAVN2ZGNWIYP3U7KZV3R2TA

FROM caddy:latest
COPY --from=downloader /download/Caddyfile /etc/caddy/Caddyfile
