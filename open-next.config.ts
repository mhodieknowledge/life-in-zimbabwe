/**
 * How the site runs on Cloudflare Workers (docs/CLOUDFLARE.md).
 *
 * Chosen for the free plan:
 *   - pages and data in D1 (lib/cloudflare/d1-incremental-cache.ts), with
 *     the Cache API in front so a busy page is read from the visitor's
 *     region rather than from D1 on every request;
 *   - revalidation times in D1 too, so `/api/revalidate` reaches every
 *     region at once;
 *   - background rebuilds in memory: a stale page is served while the
 *     fresh one renders, without Durable Objects or Queues.
 */
import { defineCloudflareConfig } from '@opennextjs/cloudflare'
import { withRegionalCache } from '@opennextjs/cloudflare/overrides/incremental-cache/regional-cache'
import d1NextTagCache from '@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache'
import memoryQueue from '@opennextjs/cloudflare/overrides/queue/memory-queue'
import d1IncrementalCache from './lib/cloudflare/d1-incremental-cache'

export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(d1IncrementalCache, { mode: 'long-lived' }),
  tagCache: d1NextTagCache,
  queue: memoryQueue,
})
