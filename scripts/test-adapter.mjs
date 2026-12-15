// Isolate the Prisma + libsql adapter issue outside Next.js
import { PrismaClient } from '@prisma/client'
import { PrismaLibSQL } from '@prisma/adapter-libsql'

console.log('env TURSO_DATABASE_URL set?', Boolean(process.env.TURSO_DATABASE_URL))

const url = process.env.TURSO_DATABASE_URL?.trim()
if (url) {
  try {
    const adapter = new PrismaLibSQL({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
    })
    const db = new PrismaClient({ adapter })
    const apps = await db.app.findMany({ select: { name: true } })
    console.log('ADAPTER PATH OK, apps:', apps.map((a) => a.name).join(', '))
    await db.$disconnect()
  } catch (e) {
    console.log('ADAPTER PATH FAILED:', e.constructor?.name, e.message?.slice(0, 300))
  }
} else {
  console.log('no TURSO env — would take fallback path')
}
