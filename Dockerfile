# syntax=docker/dockerfile:1
#
# One image, two jobs: the site (`next start`) and the collector scheduler
# (`scripts/scheduler.mts`). compose.yaml runs it twice with different
# commands, against one database file on a shared volume.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# The pre-built pages are rendered against an empty, migrated database:
# the real one is on a volume that only exists at run time. The scheduler
# rebuilds every page from the real data as soon as the site starts.
RUN mkdir -p /tmp/build \
 && export DATABASE_PATH=/tmp/build/life-in-zim.db \
 && node --import tsx scripts/migrate.mts \
 && node --import tsx scripts/seed.ts \
 && npm run build \
 && rm -rf /tmp/build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ARG GIT_COMMIT_SHA=unknown
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/data/life-in-zim.db \
    GIT_COMMIT_SHA=$GIT_COMMIT_SHA

RUN useradd --system --uid 1001 --create-home app \
 && mkdir -p /data && chown -R app:app /data

# The whole dependency tree, dev included: `next start` loads
# next.config.ts through the TypeScript package, and the scheduler runs
# the collectors through tsx.
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/.next ./.next
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/package.json /app/next.config.ts /app/tsconfig.json ./
# Sources the scheduler runs directly; the site itself runs from .next.
COPY --from=build --chown=app:app /app/lib ./lib
COPY --from=build --chown=app:app /app/data ./data
COPY --from=build --chown=app:app /app/scripts ./scripts

USER app
EXPOSE 3000
VOLUME ["/data"]

# Liveness only. The data-health endpoint answers 503 on an empty
# database, which is the normal state of a new server for its first few
# minutes and is not a reason to call the container unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health?live=1').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Migrations are idempotent and quick, so the site applies them itself on
# start: a deploy that adds one can never serve against the old schema.
CMD ["sh", "-c", "node --import tsx scripts/migrate.mts && exec node_modules/.bin/next start"]
