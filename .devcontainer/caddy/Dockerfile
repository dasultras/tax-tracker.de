FROM debian:latest AS downloader

RUN apt-get update && apt-get install -y curl
WORKDIR /download
RUN curl -o Caddyfile https://raw.githubusercontent.com/DasULTRAS/tax-tracker/main/.devcontainer/caddy/Caddyfile?token=GHSAT0AAAAAACRNT3QVQDGVRNVMDM5QICO6ZV3TLWA

FROM caddy:latest
COPY --from=downloader /download/Caddyfile /etc/caddy/Caddyfile
