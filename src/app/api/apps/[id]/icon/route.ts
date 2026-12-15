import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getMime } from '@/lib/mime'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_ICON_BYTES = 2 * 1024 * 1024 // 2 MB — plenty for a logo, small enough to keep the DB lean

// GET /api/apps/[id]/icon — serve the app's profile picture
// (404 when none is set — the UI falls back to the letter tile)
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const app = await db.app.findUnique({
    where: { id },
    select: { iconData: true, iconMime: true },
  })
  if (!app?.iconData || !app.iconMime) {
    return new Response('No profile pic set for this app', { status: 404 })
  }
  return new Response(new Uint8Array(app.iconData), {
    headers: {
      'Content-Type': app.iconMime,
      'Cache-Control': 'no-store', // always show the newest pic right away
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

// PUT /api/apps/[id]/icon — set or replace the profile picture (multipart field "icon")
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const app = await db.app.findUnique({ where: { id }, select: { id: true } })
    if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })

    const form = await request.formData()
    const icon = form.get('icon')
    if (!(icon instanceof File)) {
      return NextResponse.json({ error: 'Pick an image file first.' }, { status: 400 })
    }

    const ext = icon.name.includes('.') ? icon.name.split('.').pop()!.toLowerCase() : ''
    const mime = icon.type && icon.type !== 'application/octet-stream' ? icon.type : getMime(`x.${ext}`)
    if (!mime.startsWith('image/')) {
      return NextResponse.json(
        { error: 'That file is not an image — pick a PNG, JPG, GIF, WebP or SVG.' },
        { status: 400 }
      )
    }
    if (icon.size > MAX_ICON_BYTES) {
      return NextResponse.json(
        { error: `That picture is too large (${(icon.size / 1024 / 1024).toFixed(1)} MB). Limit is 2 MB.` },
        { status: 400 }
      )
    }

    const content = Buffer.from(await icon.arrayBuffer())
    await db.app.update({
      where: { id },
      data: { iconData: new Uint8Array(content), iconMime: mime },
    })
    return NextResponse.json({ ok: true, hasIcon: true })
  } catch {
    return NextResponse.json({ error: 'Could not save the profile pic — please try again.' }, { status: 400 })
  }
}

// DELETE /api/apps/[id]/icon — remove the pic, back to the letter tile
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const app = await db.app.findUnique({ where: { id }, select: { id: true } })
  if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })
  await db.app.update({ where: { id }, data: { iconData: null, iconMime: null } })
  return NextResponse.json({ ok: true, hasIcon: false })
}
