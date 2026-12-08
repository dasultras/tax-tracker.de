# WHY: --build-context eric-sdk=<extracted Linux-x86_64 SDK> replaces this empty stage
FROM scratch AS eric-sdk

FROM oven/bun:1.4.5-debian AS bun

FROM node:26-trixie-slim AS build-base
ARG TARGETARCH
RUN test "$TARGETARCH" = amd64
WORKDIR /app
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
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
ARG ERIC_HERSTELLER_ID=
RUN BUILD_ERIC_HERSTELLER_ID="$ERIC_HERSTELLER_ID" bun run build

FROM build-base AS prod
RUN bun install --frozen-lockfile --production
COPY LICENSE LICENSE-EXCEPTION ./
COPY packages/eric/src ./packages/eric/src
COPY packages/shared ./packages/shared
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/eric/dist ./apps/eric/dist
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
RUN mkdir -p /empty

FROM node:26-trixie-slim
WORKDIR /app
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    ERIC_LIB_DIR=/opt/eric/lib
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=prod /app ./
COPY --from=prod --chown=node:node /empty ./data
# WHY: only libraries and the license enter the image; samples and test certificates stay out
COPY --from=eric-sdk lib /opt/eric/lib
COPY --from=eric-sdk lizenz.pdf /opt/eric/lizenz.pdf
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
