import { redirect } from 'next/navigation'

/**
 * The shop rack is gone.
 *
 * Prices are no longer tied to a shop, so there is nothing for a
 * per-store page to show. Anyone holding an old link lands on the shelf
 * that replaced it.
 */
export default function StoresPage() {
  redirect('/products')
}
