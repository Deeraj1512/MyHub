import { db } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Inject <base href> so that relative asset paths (./assets/app.js) resolve
// correctly no matter where the app is viewed from (iframe or new tab).
function injectBase(html: string, baseHref: string): string {
  if (/<base\s/i.test(html)) return html
  const tag = `<base href="${baseHref}">`
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}\n    ${tag}`)
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${tag}</head>`)
  }
  return `${tag}\n${html}`
}

function notFoundPage(slug: string, path: string): Response {
  return new Response(
    `<!doctype html><html><head><meta charset="utf-8"><title>Not found</title></head>
     <body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#0d1512;color:#8fd3c7;">
     <div style="text-align:center;"><h1>404</h1><p>File not found in app "${slug}": ${path}</p></div></body></html>`,
    { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  )
}

// GET /api/serve/[slug]/[[...path]] — serves the live files of the latest version
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; path?: string[] }> }) {
  const { slug, path } = await params
  const requestedPath = (path && path.length > 0 ? path.join('/') : 'index.html').replace(/\/+$/, '') || 'index.html'

  const app = await db.app.findUnique({ where: { slug } })
  if (!app) return notFoundPage(slug, requestedPath)

  const deploy = await db.deploy.findFirst({
    where: { appId: app.id, status: 'ready' },
    orderBy: { version: 'desc' },
  })
  if (!deploy) {
    return new Response('This app has no working version yet.', { status: 404 })
  }

  // 1) exact file match
  let file = await db.deployFile.findUnique({
    where: { deployId_path: { deployId: deploy.id, path: requestedPath } },
  })

  // 2) SPA fallback: unknown path without extension (or navigation) -> index.html
  if (!file) {
    const looksLikeNavigation = !requestedPath.includes('.') || requestedPath.endsWith('.html')
    if (looksLikeNavigation) {
      file = await db.deployFile.findUnique({
        where: { deployId_path: { deployId: deploy.id, path: 'index.html' } },
      })
    }
  }

  if (!file) return notFoundPage(slug, requestedPath)

  const baseHref = `/api/serve/${slug}/`
  let body: Uint8Array<ArrayBuffer>
  const headers = new Headers({
    'Content-Type': file.mime,
    'Cache-Control': 'no-store',
  })

  if (file.mime.startsWith('text/html')) {
    const html = Buffer.from(file.content).toString('utf-8')
    const patched = injectBase(html, baseHref)
    body = new TextEncoder().encode(patched)
  } else {
    body = new Uint8Array(file.content)
  }

  headers.set('Content-Length', String(body.byteLength))
  return new Response(body, { status: 200, headers })
}
