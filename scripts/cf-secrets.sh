#!/usr/bin/env bash
#
# Upload the site's secrets to the Cloudflare Worker, from the environment.
# Kept by Cloudflare across deploys, so this is needed once, and again
# only when a secret changes.
#
#   set -a; . ./my-secrets.env; set +a     # KEY=value lines, kept out of git
#   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… npm run cf:secrets
#
# Only the variables that are set are sent; an unset one is left as it is
# on Cloudflare. The plain settings (SITE_URL, OPENAI_MODEL, …) are in
# wrangler.jsonc, not here.

set -euo pipefail

node -e '
  const keys = ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "REVALIDATE_SECRET",
    "OPENAI_API_KEY", "BRAVE_API_KEY", "ANTHROPIC_API_KEY", "GREY_API_URL"]
  const out = {}
  for (const k of keys) if (process.env[k]?.trim()) out[k] = process.env[k].trim()
  if (!Object.keys(out).length) { console.error("No secrets in the environment: nothing to upload."); process.exit(1) }
  console.error("Uploading: " + Object.keys(out).join(", "))
  process.stdout.write(JSON.stringify(out))
' | npx wrangler secret bulk
