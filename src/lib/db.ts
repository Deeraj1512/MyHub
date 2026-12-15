import { PrismaClient } from '@prisma/client'
import { PrismaLibSQL } from '@prisma/adapter-libsql'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// MyHub's brain lives in two possible places:
//
// 1. TURSO_DATABASE_URL is set (Netlify / any serverless host)
//    -> every table AND every hosted app's files live in the Turso cloud
//       database, so MyHub needs no writable disk and works anywhere.
//
// 2. No Turso env vars (workspace preview / local dev)
//    -> plain SQLite file, exactly like before. Same schema, same code.
function makeDb(): PrismaClient {
  const url = process.env.TURSO_DATABASE_URL?.trim()
  if (url) {
    // @prisma/adapter-libsql 6.16+ takes a config object and builds
    // the libsql client itself (passing a client instance breaks it)
    const adapter = new PrismaLibSQL({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
    })
    return new PrismaClient({ adapter })
  }
  return new PrismaClient()
}

export const db = globalForPrisma.prisma ?? makeDb()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
