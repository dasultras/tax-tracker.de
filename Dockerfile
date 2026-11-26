FROM oven/bun:1.4.2-debian AS bun

FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
COPY apps/api/package.json ./apps/api/
COPY apps/eric/package.json ./apps/eric/
COPY apps/web/package.json ./apps/web/
COPY packages/eric/package.json ./packages/eric/
COPY packages/shared/package.json ./packages/shared/

FROM base AS build
RUN bun install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN bun run build

FROM base AS runtime
ENV NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000
RUN bun install --frozen-lockfile --production
COPY packages/eric/src ./packages/eric/src
COPY packages/shared ./packages/shared
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/eric/dist ./apps/eric/dist
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static

RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
