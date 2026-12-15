/**
 * Seed MyHub with a sample "Welcome" app so the dashboard is alive from day one.
 * Run: bun scripts/seed.ts
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

const WELCOME_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Welcome to MyHub</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    min-height: 100vh;
    display: flex; align-items: center; justify-content: center;
    background: linear-gradient(160deg, #07211d 0%, #0d3a33 55%, #11554a 100%);
    color: #e6fffa; padding: 24px;
  }
  .card {
    max-width: 640px; width: 100%;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(94,234,212,0.25);
    border-radius: 20px; padding: 40px;
    box-shadow: 0 24px 60px rgba(0,0,0,0.35);
    backdrop-filter: blur(8px);
  }
  .badge {
    display: inline-block; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase;
    color: #5eead4; border: 1px solid rgba(94,234,212,0.4);
    padding: 6px 14px; border-radius: 999px; margin-bottom: 20px;
  }
  h1 { font-size: 34px; line-height: 1.2; margin-bottom: 14px; }
  h1 span { color: #5eead4; }
  p { color: #b9e8de; line-height: 1.7; margin-bottom: 12px; font-size: 15px; }
  .row { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 26px; }
  .pill {
    background: rgba(94,234,212,0.12); color: #99f6e4;
    padding: 10px 16px; border-radius: 12px; font-size: 13px;
    border: 1px solid rgba(94,234,212,0.2);
  }
  .foot { margin-top: 30px; font-size: 12px; color: #6fa89d; }
</style>
</head>
<body>
  <div class="card">
    <div class="badge">Sample app &middot; Version 1</div>
    <h1>This app lives inside <span>MyHub</span></h1>
    <p>Hello! I am the demo app of your personal hosting platform. I was uploaded as files and stored inside MyHub's own database, so I stay online on free hosting forever.</p>
    <p>Every app you add — Blueprint, Wave, Prompt Optimizer, and everything you build next — will live here just like me, one click away.</p>
    <div class="row">
      <div class="pill">Upload a zip to publish</div>
      <div class="pill">Sync a GitHub repo to update</div>
      <div class="pill">Every version kept in history</div>
    </div>
    <div class="foot">MyHub &middot; Your apps. Your rules. $0/month.</div>
  </div>
</body>
</html>`

const INFO_JSON = JSON.stringify(
  {
    app: 'welcome',
    hostedBy: 'MyHub',
    note: 'This file proves multi-file apps work: MyHub serves every file of your zip.',
    version: 1,
  },
  null,
  2
)

async function main() {
  const existing = await db.app.findUnique({ where: { slug: 'welcome' } })
  if (existing) {
    console.log('Seed skipped — "welcome" app already exists.')
    return
  }

  const app = await db.app.create({
    data: {
      name: 'Welcome',
      slug: 'welcome',
      description: 'The built-in demo app that shows how MyHub hosts your apps.',
    },
  })

  const files = [
    { path: 'index.html', content: Buffer.from(WELCOME_HTML, 'utf-8') },
    { path: 'data/info.json', content: Buffer.from(INFO_JSON, 'utf-8') },
  ]

  await db.deploy.create({
    data: {
      appId: app.id,
      version: 1,
      source: 'seed',
      status: 'ready',
      fileCount: files.length,
      totalSize: files.reduce((s, f) => s + f.content.byteLength, 0),
      message: 'Built-in sample app',
      files: {
        create: files.map((f) => ({
          path: f.path,
          mime: f.path.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/json',
          size: f.content.byteLength,
          content: f.content,
        })),
      },
    },
  })

  console.log('Seeded "Welcome" app with 1 deploy and', files.length, 'files.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
