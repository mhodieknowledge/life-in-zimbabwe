#!/usr/bin/env bash
#
# Tell the live site its data changed, then load the main pages once so
# the rebuilt versions are ready before the next reader arrives.
#
# Used by the collector workflow after a collection, by cf-deploy.sh, and
# by the post-deploy workflow after Vercel publishes a new build (whose pre-rendered pages may
# have been built while the database was unreachable).
#
#   SITE_URL=https://www.zimindex.co.zw REVALIDATE_SECRET=… bash scripts/refresh-site.sh

set -uo pipefail

SITE_URL="${SITE_URL:-https://www.zimindex.co.zw}"
SITE_URL="${SITE_URL%/}"

# On Cloudflare, straight into the page cache's tag table in D1, through
# Cloudflare's API rather than the site. The site sits behind bot
# protection (docs/CLOUDFLARE.md) that would challenge a script calling
# /api/revalidate from GitHub Actions, and every request it does let
# through is one of the Worker's 100,000 a day. Writing the tags here is
# exactly what /api/revalidate does (revalidateTag writes these rows);
# the in-memory memo it also clears expires within a minute on its own.
# No warming either: a page is rebuilt by its next reader.
if [ -n "${CLOUDFLARE_API_TOKEN:-}" ] && [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ]; then
  now=$(date +%s000)
  # Tags carry the live build's id: cf-deploy.sh records it in deploy_meta.
  # Before the first deploy that does, it is read off the cache's keys.
  if npx wrangler d1 execute zimindex-cache --remote --command "
    CREATE TABLE IF NOT EXISTS deploy_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO revalidations (tag, revalidatedAt, stale, expire)
      SELECT b.id || '/' || t.tag, ${now}, ${now}, NULL
      FROM (SELECT COALESCE(
              (SELECT value FROM deploy_meta WHERE key = 'build_id'),
              (SELECT substr(key, 1, instr(key, '/') - 1) FROM next_cache LIMIT 1)) AS id) b,
           (SELECT 'data' AS tag UNION ALL SELECT 'home' UNION ALL SELECT '_N_T_/layout') t
      WHERE b.id IS NOT NULL;" >/tmp/revalidate.out 2>&1; then
    echo "revalidated in D1 (data, home, layout)"
  else
    cat /tmp/revalidate.out
    echo "::warning::Could not write the revalidation to D1; pages refresh on their six-hourly timers instead."
  fi
  exit 0
fi

if [ -z "${REVALIDATE_SECRET:-}" ]; then
  echo "REVALIDATE_SECRET is not set: pages will refresh on their six-hourly timers instead."
  exit 0
fi

code=$(curl -sS -o /tmp/revalidate.out -w '%{http_code}' -X POST \
  -H "authorization: Bearer ${REVALIDATE_SECRET}" "${SITE_URL}/api/revalidate" || echo 000)
echo "revalidate: HTTP ${code} $(cat /tmp/revalidate.out 2>/dev/null)"
if [ "$code" != "200" ]; then
  echo "::warning::The site did not accept the refresh (HTTP ${code}). Check REVALIDATE_SECRET matches on the host (Cloudflare) and in GitHub."
  exit 0
fi

if [ "${WARM:-true}" = "false" ]; then
  echo "refreshed; pages rebuild on their next visit (no warming for a rates-only run)"
  exit 0
fi

# Every URL in the sitemap, plus the pages that are not in it. Twice: the
# first request after a revalidation may be served the old page while the
# new one is built; the second collects the new one.
paths=$(curl -sS --max-time 30 "${SITE_URL}/sitemap.xml" | grep -o '<loc>[^<]*' | sed 's#<loc>##' | sed "s#^https\?://[^/]*##")
paths="$paths / /products /ask"
for pass in 1 2; do
  for p in $paths; do
    curl -sS -o /dev/null --max-time 60 "${SITE_URL}${p}" || true
  done
done
echo "warmed $(echo "$paths" | wc -w) pages"
