import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { createDeploy } from '@/lib/deploy'
import { parseRepoUrl, pullAppFiles } from '@/lib/github'
import { slugify, uniqueSlug } from '@/lib/slug'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/github/deploy — publish an app from a GitHub repo (new app or new version of existing)
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      repoUrl?: string
      branch?: string
      folder?: string
      appId?: string
      name?: string
    }
    if (!body.repoUrl) {
      return NextResponse.json({ error: 'Please paste a GitHub repo link.' }, { status: 400 })
    }

    const ref = parseRepoUrl(body.repoUrl)
    const branch = body.branch || 'main'
    const folder = body.folder ?? ''

    const { files, warnings } = await pullAppFiles(ref, branch, folder)
    const repoNote = `github.com/${ref.owner}/${ref.repo} @ ${branch}${folder ? ` /${folder}` : ''}`

    let app
    if (body.appId) {
      app = await db.app.findUnique({ where: { id: body.appId } })
      if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })
      app = await db.app.update({
        where: { id: app.id },
        data: {
          githubRepo: `${ref.owner}/${ref.repo}`,
          githubBranch: branch,
          githubFolder: folder,
          updatedAt: new Date(),
        },
      })
    } else {
      const name = (body.name ?? '').trim() || ref.repo
      const existing = await db.app.findMany({ select: { slug: true } })
      const slug = await uniqueSlug(slugify(name), new Set(existing.map((a) => a.slug)))
      app = await db.app.create({
        data: {
          name,
          slug,
          githubRepo: `${ref.owner}/${ref.repo}`,
          githubBranch: branch,
          githubFolder: folder,
        },
      })
    }

    const deploy = await createDeploy({
      appId: app.id,
      appSlug: app.slug,
      source: 'github',
      files,
      message: warnings.join(' ') || undefined,
      repoNote,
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
    const message = err instanceof Error ? err.message : 'GitHub deploy failed — please try again.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
