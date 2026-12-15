// Apply MyHub's schema to the Turso cloud DB and report table counts.
// Idempotent: CREATE TABLE IF NOT EXISTS via the generated DDL.
import { createClient } from '@libsql/client'
import { readFileSync } from 'node:fs'

const url = process.argv[2]
const token = process.argv[3]
if (!url || !token) {
  console.error('usage: node turso-setup.mjs <url> <token>')
  process.exit(1)
}

const client = createClient({ url, authToken: token })

const ddl = readFileSync('/home/z/my-project/scripts/turso-init.sql', 'utf8')
// Turso supports multiple statements per execute() via batch — split on ';' at line ends
const statements = ddl
  .split(/;\s*\n/)
  .map((s) => s.trim())
  .filter((s) => s.length > 0 && !s.startsWith('--') || s.includes('CREATE'))

let applied = 0
for (const stmt of statements) {
  const sql = stmt
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .trim()
  if (!sql) continue
  await client.execute(sql.replace(/CREATE TABLE /g, 'CREATE TABLE IF NOT EXISTS '))
  applied++
}
console.log(`applied ${applied} statements`)

const tables = await client.execute(
  `SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`
)
console.log('tables:', tables.rows.map((r) => r.name).join(', '))
