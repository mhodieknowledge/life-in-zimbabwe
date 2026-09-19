import { migrate } from 'drizzle-orm/libsql/migrator'
import { db } from '../lib/db'

await migrate(db, { migrationsFolder: './lib/db/migrations' })
console.log('migrations applied')
