import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { extractZip, prepareLooseFiles } from '@/lib/zip'
import { createDeploy } from '@/lib/deploy'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/apps/[id]/deploys — publish a new version from an uploaded zip OR a raw folder
// - zip mode:    field "file" = a .zip archive
// - folder mode: fields "paths" (relative path strings) + "files" (File blobs), same order
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const app = await db.app.findUnique({ where: { id } })
    if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })

    const form = await request.formData()
    const zipFile = form.get('file')
    const isZip = zipFile instanceof File

    let files
    let warnings: string[]

    if (isZip) {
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
      const entries = await Promise.all(
        blobs.map(async (blob, i) => ({ path: paths[i], content: Buffer.from(await blob.arrayBuffer()) }))
      )
      ;({ files, warnings } = prepareLooseFiles(entries))
    }

    const deploy = await createDeploy({
      appId: app.id,
      appSlug: app.slug,
      source: 'upload',
      files,
      message: warnings.join(' ') || undefined,
    })

    return NextResponse.json({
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
