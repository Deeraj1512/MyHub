import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { extractZip, prepareLooseFiles } from '@/lib/zip'
import { createDeploy } from '@/lib/deploy'
import { slugify, uniqueSlug } from '@/lib/slug'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET /api/apps — list every hosted app with its latest version info
export async function GET() {
  const apps = await db.app.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      githubRepo: true,
      iconMime: true,
      createdAt: true,
      updatedAt: true,
      deploys: { orderBy: { version: 'desc' }, select: { version: true, status: true, createdAt: true, totalSize: true, source: true } },
    },
    orderBy: { updatedAt: 'desc' },
  })

  const data = apps.map((a) => {
    const latest = a.deploys[0]
    return {
      id: a.id,
      name: a.name,
      slug: a.slug,
      description: a.description,
      githubRepo: a.githubRepo,
      hasIcon: Boolean(a.iconMime),
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      latestVersion: latest?.version ?? 0,
      latestStatus: latest?.status ?? 'none',
      latestSource: latest?.source ?? null,
      lastDeployAt: latest?.createdAt ?? null,
      latestSize: latest?.totalSize ?? 0,
      deployCount: a.deploys.length,
    }
  })
  return NextResponse.json({ apps: data })
}

// POST /api/apps — create a new app from an uploaded zip OR a raw folder (multipart form)
// - zip mode:     field "file" = a .zip archive
// - folder mode:  fields "paths" (relative path strings) + "files" (File blobs), same order
export async function POST(request: Request) {
  try {
    const form = await request.formData()
    const zipFile = form.get('file')
    const rawName = ((form.get('name') as string) ?? '').trim()
    const isZip = zipFile instanceof File

    let files
    let warnings: string[]
    let name = rawName

    if (isZip) {
      if (!name) name = (zipFile as File).name.replace(/\.zip$/i, '') || 'My App'
      const buffer = Buffer.from(await (zipFile as File).arrayBuffer())
      ;({ files, warnings } = extractZip(buffer))
    } else {
      const blobs = form.getAll('files').filter((f): f is File => f instanceof File)
      const paths = form.getAll('paths').filter((p): p is string => typeof p === 'string')
      if (blobs.length === 0 || blobs.length !== paths.length) {
        return NextResponse.json(
          { error: 'Nothing to publish — drop a folder or a zip file into the box first.' },
          { status: 400 }
        )
      }
      if (!name) {
        // Derive the app name from the uploaded folder's name when possible
        const roots = new Set(paths.map((p) => p.split('/')[0]).filter(Boolean))
        name = roots.size === 1 ? [...roots][0] : 'My App'
      }
      const entries = await Promise.all(
        blobs.map(async (blob, i) => ({ path: paths[i], content: Buffer.from(await blob.arrayBuffer()) }))
      )
      ;({ files, warnings } = prepareLooseFiles(entries))
    }
    name = name.trim() || 'My App'

    const existing = await db.app.findMany({ select: { slug: true } })
    const taken = new Set(existing.map((a) => a.slug))
    const slug = await uniqueSlug(slugify(name), taken)

    const app = await db.app.create({
      data: { name, slug, description: null },
    })
    const deploy = await createDeploy({
      appId: app.id,
      appSlug: app.slug,
      source: 'upload',
      files,
      message: warnings.join(' ') || undefined,
    })

    return NextResponse.json({
      app: { id: app.id, name: app.name, slug: app.slug },
      deploy: {
        id: deploy.id,
        version: deploy.version,
        fileCount: deploy.fileCount,
        totalSize: deploy.totalSize,
        createdAt: deploy.createdAt,
      },
      warnings,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upload failed — please try again.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
