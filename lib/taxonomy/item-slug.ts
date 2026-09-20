/** A file-name for a product name: "Bread Baker's Inn" → bread-bakers-inn. */
export function itemSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
