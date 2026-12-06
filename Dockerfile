FROM --platform=$BUILDPLATFORM oven/bun:1.4.5-debian AS build-bun

FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS build-base
WORKDIR /app
COPY --from=build-bun /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
COPY apps/api/package.json ./apps/api/
COPY apps/eric/package.json ./apps/eric/
COPY apps/web/package.json ./apps/web/
COPY packages/eric/package.json ./packages/eric/
COPY packages/shared/package.json ./packages/shared/

FROM build-base AS build
RUN bun install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN bun run build

FROM build-base AS prod
ARG TARGETARCH
# WHY: install natively on $BUILDPLATFORM so linux/arm64 builds need no QEMU for Bun
RUN case "$TARGETARCH" in \
      amd64) cpu=x64 ;; \
      arm64) cpu=arm64 ;; \
      *) echo "Unsupported TARGETARCH: $TARGETARCH" >&2; exit 1 ;; \
    esac && \
    bun install --frozen-lockfile --production --os=linux --cpu="$cpu"
COPY LICENSE LICENSE-EXCEPTION ./
COPY packages/eric/src ./packages/eric/src
COPY packages/shared ./packages/shared
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/eric/dist ./apps/eric/dist
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
RUN mkdir -p /empty

FROM oven/bun:1.4.5-debian AS bun

FROM node:24-trixie-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=prod /app ./
COPY --from=prod --chown=node:node /empty ./data
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# WHY: --build-context eric-sdk=<extracted Linux-x86_64 SDK> replaces this empty stage, so builds without it fail
FROM scratch AS eric-sdk

# WHY: only libraries and the license enter the image; samples and test certificates stay out
FROM runtime AS eric
COPY --from=eric-sdk lib /opt/eric/lib
COPY --from=eric-sdk lizenz.pdf /opt/eric/lizenz.pdf
ENV ERIC_LIB_DIR=/opt/eric/lib
EXPOSE 3002
CMD ["bun", "run", "apps/eric/dist/index.js"]

# WHY: the default target stays the public image without ERiC
FROM runtime
