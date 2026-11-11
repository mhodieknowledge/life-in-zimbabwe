#!/usr/bin/env bash
#
# Build the site for Cloudflare Workers, deploy it, and refresh its pages.
# Setup: docs/CLOUDFLARE.md.
#
#   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… npm run cf:deploy
#
# With TURSO_DATABASE_URL and TURSO_AUTH_TOKEN set, pages are pre-rendered
# from real data; without them they go out as holding pages, and the
# refresh at the end rebuilds them either way (it needs REVALIDATE_SECRET).

set -euo pipefail

npm run cf:build
# /api/health reports the commit it is running.
npx wrangler deploy --var "GIT_COMMIT_SHA:${GITHUB_SHA:-$(git rev-parse HEAD)}"

# The Worker's secrets, from this environment when they are in it (the
# GitHub workflow passes them). The Worker exists by now, so this also
# works on the very first deploy.
if [ -n "${TURSO_DATABASE_URL:-}" ]; then
  bash scripts/cf-secrets.sh
fi

# The page cache's tables. Wrangler created the database on the first
# deploy if it did not exist; creating the tables is idempotent. Rows left
# by earlier builds are never read again (keys carry the build id), so
# they go.
build_id=$(cat .next/BUILD_ID)
npx wrangler d1 execute zimindex-cache --remote --command "
  CREATE TABLE IF NOT EXISTS revalidations (tag TEXT NOT NULL, revalidatedAt INTEGER NOT NULL, stale INTEGER, expire INTEGER DEFAULT NULL, UNIQUE(tag) ON CONFLICT REPLACE);
  CREATE TABLE IF NOT EXISTS next_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, last_modified INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS deploy_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT OR REPLACE INTO deploy_meta (key, value) VALUES ('build_id', '${build_id}');
  DELETE FROM next_cache WHERE key NOT LIKE '${build_id}/%';
  DELETE FROM revalidations WHERE tag NOT LIKE '${build_id}/%';"

bash scripts/refresh-site.sh
