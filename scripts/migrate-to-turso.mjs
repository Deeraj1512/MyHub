// One-time migration: copy all rows from the local SQLite file (workspace)
// to the Turso cloud DB, so the cloud copy starts with the same apps/files.
import { createClient } from '@libsql/client'

const LOCAL = 'file:/home/z/my-project/db/myhub.db'
const TURSO_URL = process.argv[2]
const TURSO_TOKEN = process.argv[3]
if (!TURSO_URL || !TURSO_TOKEN) {
  console.error('usage: node migrate-to-turso.mjs <url> <token>')
  process.exit(1)
}

const src = createClient({ url: LOCAL })
const dst = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN })

async function copyTable(table, columns, transform, mode) {
  const res = await src.execute(`SELECT * FROM "${table}"`)
  let count = 0
  for (const row of res.rows) {
    const values = columns.map((c) => {
      let v = row[c]
      if (transform) v = transform(c, v)
      return v
    })
    const placeholders = columns.map(() => '?').join(', ')
    await dst.execute({
      sql: `INSERT OR ${mode === 'REPLACE' ? 'REPLACE' : 'IGNORE'} INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})`,
      args: values,
    })
    count++
  }
  console.log(`${table}: ${count} rows copied`)
}

// libsql returns DATETIME columns as ISO strings already — pass through as-is.
await copyTable('App', ['id', 'name', 'slug', 'description', 'iconData', 'iconMime', 'githubRepo', 'githubBranch', 'githubFolder', 'createdAt', 'updatedAt'])
await copyTable('Deploy', ['id', 'appId', 'version', 'source', 'status', 'fileCount', 'totalSize', 'message', 'log', 'createdAt'])
await copyTable('DeployFile', ['id', 'deployId', 'path', 'mime', 'size', 'content'])
await copyTable('Setting', ['id', 'githubToken', 'hubIconData', 'hubIconMime', 'hubIconUpdatedAt'], null, 'REPLACE')

// sanity: counts on the destination
for (const t of ['App', 'Deploy', 'DeployFile', 'Setting']) {
  const r = await dst.execute(`SELECT COUNT(*) as c FROM "${t}"`)
  console.log(`turso ${t}: ${r.rows[0].c} rows`)
}
console.log('MIGRATION DONE')
