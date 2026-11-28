# Working on ZiMINDEX

- **Always merge and deploy.** When a change is done and checked, merge it
  into `main` and push. A push to `main` deploys the site to Cloudflare
  (`.github/workflows/cloudflare.yml`). Then confirm the deploy run passed.
- The site runs on Cloudflare Workers (`wrangler.jsonc`, `docs/CLOUDFLARE.md`).
  Vercel and Render are no longer used.
