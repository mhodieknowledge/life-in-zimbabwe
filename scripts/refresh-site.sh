#!/usr/bin/env bash
#
# Tell the live site its data changed, then load the main pages once so
# the rebuilt versions are ready before the next reader arrives.
#
# Used by the collector workflow after a collection, and by the post-deploy
# workflow after Vercel publishes a new build (whose pre-rendered pages may
# have been built while the database was unreachable).
#
#   SITE_URL=https://www.zimindex.co.zw REVALIDATE_SECRET=… bash scripts/refresh-site.sh

set -uo pipefail

SITE_URL="${SITE_URL:-https://www.zimindex.co.zw}"
SITE_URL="${SITE_URL%/}"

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
