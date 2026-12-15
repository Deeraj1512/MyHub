import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { db } from '@/lib/db'

const DEFAULT_ICON_FILE = path.join(process.cwd(), 'public', 'hub-icon-default.png')

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/hub-icon — MyHub's own profile picture.
// Serves the custom pic when one is set, otherwise serves the built-in default logo.
// Used for: browser-tab favicon, header logo, Apple touch icon, PWA home-screen icon.
//
// ⚠️ Always respond with the image bytes directly — never a redirect.
// A 307 to a URL built from `request.url` leaks the internal origin
// (localhost:3000) through the public preview proxy, where it is
// unreachable for the user's browser and the logo shows up broken.
export async function GET() {
  const s = await db.setting.findUnique({
    where: { id: 'main' },
    select: { hubIconData: true, hubIconMime: true },
  })
  if (s?.hubIconData && s.hubIconMime) {
    return new Response(new Uint8Array(s.hubIconData), {
      headers: {
        'Content-Type': s.hubIconMime,
        'Cache-Control': 'no-store', // always show the newest pic right away
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }
  // No custom pic — serve the built-in default logo (public/hub-icon-default.png)
  try {
    const png = await readFile(DEFAULT_ICON_FILE)
    return new Response(new Uint8Array(png), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store', // logo swaps show up instantly, no stale cache
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response('MyHub icon file is missing', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
