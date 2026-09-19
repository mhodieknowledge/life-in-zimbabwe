import type { Config } from 'drizzle-kit'

/**
 * Schema generation only. Migrations are applied by `scripts/migrate.mts`
 * through the same libSQL client the app uses, so this needs to reach the
 * database only when generating a diff.
 */
export default {
  schema: './lib/db/schema.ts',
  out: './lib/db/migrations',
  dialect: 'turso',
  dbCredentials: {
    url: process.env.TURSO_DATABASE_URL ?? `file:${process.env.DATABASE_PATH ?? './data/life-in-zim.db'}`,
    authToken: process.env.TURSO_AUTH_TOKEN,
  },
} satisfies Config
