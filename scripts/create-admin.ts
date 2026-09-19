/**
 * Create or update an administrator.
 * Usage: npx tsx scripts/create-admin.ts <email> <password> [role]
 */
import { db, schema } from '../lib/db'
import { hashPassword } from '../lib/auth'
import { eq } from 'drizzle-orm'

const [email, password, role = 'admin'] = process.argv.slice(2)

if (!email || !password) {
  console.error('Usage: npx tsx scripts/create-admin.ts <email> <password> [role]')
  process.exit(1)
}
if (password.length < 10) {
  console.error('Password must be at least 10 characters.')
  process.exit(1)
}

const existing = await db.select().from(schema.users).where(eq(schema.users.email, email)).get()
if (existing) {
  await db.update(schema.users).set({ passwordHash: hashPassword(password), role }).where(eq(schema.users.id, existing.id)).run()
  console.log(`updated ${email} (${role})`)
} else {
  await db.insert(schema.users).values({ email, passwordHash: hashPassword(password), role, displayName: email.split('@')[0] }).run()
  console.log(`created ${email} (${role})`)
}
