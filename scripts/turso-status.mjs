// Report table structure + row counts for local SQLite and Turso cloud DB.
// usage: bun turso-status.mjs <turso-url> <turso-token>
import { createClient } from '@libsql/client'

const local = createClient({ url: 'file:/home/z/my-project/db/myhub.db' })
const turso = createClient({
  url: process.argv[2],
  authToken: process.argv[3],
})

for (const [label, c] of [['LOCAL', local], ['TURSO', turso]]) {
  const t = await c.execute(
    `SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`
  )
  console.log(`== ${label} tables: ${t.rows.map((r) => r.name).join(', ')}`)
  for (const n of t.rows.map((r) => r.name)) {
    const cnt = await c.execute(`SELECT COUNT(*) as c FROM "${n}"`)
    console.log(`   ${label} ${n}: ${cnt.rows[0].c} rows`)
  }
  const s = await c.execute(
    `SELECT id, CASE WHEN githubToken IS NULL THEN 0 ELSE length(githubToken) END AS glen, CASE WHEN hubIconData IS NULL THEN 0 ELSE length(hubIconData) END AS ilen FROM Setting`
  )
  if (s.rows[0])
    console.log(
      `   ${label} Setting: githubToken len=${s.rows[0].glen}, hubIconData len=${s.rows[0].ilen}`
    )
}
