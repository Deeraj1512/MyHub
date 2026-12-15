import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/apps/[id] — full detail: app + complete version history (with deploy logs)
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const app = await db.app.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      githubRepo: true,
      githubBranch: true,
      githubFolder: true,
      iconMime: true,
      createdAt: true,
      updatedAt: true,
      deploys: {
        orderBy: { version: 'desc' },
        select: {
          id: true,
          version: true,
          source: true,
          status: true,
          fileCount: true,
          totalSize: true,
          message: true,
          log: true,
          createdAt: true,
        },
      },
    },
  })
  if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })
  return NextResponse.json({ app: { ...app, hasIcon: Boolean(app.iconMime) } })
}

// PATCH /api/apps/[id] — site settings: rename, change URL slug (like Netlify's "Change site name")
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const app = await db.app.findUnique({ where: { id } })
    if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })

    const body = (await request.json()) as { name?: string; slug?: string }
    const data: { name?: string; slug?: string } = {}

    if (body.name !== undefined) {
      const name = body.name.trim()
      if (!name) return NextResponse.json({ error: 'App name cannot be empty.' }, { status: 400 })
      data.name = name
    }

    if (body.slug !== undefined) {
      const slug = body.slug.trim().toLowerCase()
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 40) {
        return NextResponse.json(
          { error: 'URL name can only have lowercase letters, numbers and dashes (like my-cool-app).' },
          { status: 400 }
        )
      }
      if (slug !== app.slug) {
        const taken = await db.app.findUnique({ where: { slug } })
        if (taken) return NextResponse.json({ error: `The URL name "${slug}" is already taken.` }, { status: 400 })
        data.slug = slug
      }
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ app: { id: app.id, name: app.name, slug: app.slug } })
    }

    const updated = await db.app.update({ where: { id }, data })
    return NextResponse.json({
      app: { id: updated.id, name: updated.name, slug: updated.slug },
      slugChanged: Boolean(data.slug),
    })
  } catch {
    return NextResponse.json({ error: 'Could not save settings.' }, { status: 400 })
  }
}

// DELETE /api/apps/[id] — remove app + all its versions and files
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const app = await db.app.findUnique({ where: { id } })
  if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })
  await db.app.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
