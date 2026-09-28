/**
 * New data has landed: forget every cached view of the old.
 *
 * Three caches sit between the database and a reader, and all three are
 * emptied together, because emptying one leaves the next to serve the old
 * figure back:
 *
 *   - the in-process memo in lib/db/reference.ts (reference tables, the
 *     pooled shelf, per-item observations);
 *   - Next's data cache: the snapshots and shared tables tagged `data`
 *     (lib/db/snapshot.ts) and the front page's figures tagged `home`;
 *   - Next's full-route cache, the pre-rendered pages.
 *
 * Only callable from a route handler or a server action — Next refuses
 * revalidation during a render.
 */
import { revalidatePath, revalidateTag } from 'next/cache'
import { clearReferenceCache } from './db/reference'

export function refreshData() {
  clearReferenceCache()
  revalidateTag('data')
  revalidateTag('home')
  revalidatePath('/', 'layout')
}
