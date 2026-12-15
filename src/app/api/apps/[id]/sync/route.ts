import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { createDeploy } from '@/lib/deploy'
import { parseRepoUrl, pullAppFiles } from '@/lib/github'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/apps/[id]/sync — pull the latest files from the linked GitHub repo as a new version
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const app = await db.app.findUnique({ where: { id } })
    if (!app) return NextResponse.json({ error: 'App not found' }, { status: 404 })
    if (!app.githubRepo) {
      return NextResponse.json(
        { error: 'This app is not linked to a GitHub repo. Use "Update version" to upload a zip, or connect it from the GitHub deploy page.' },
        { status: 400 }
      )
    }

    const ref = parseRepoUrl(app.githubRepo)
    const branch = app.githubBranch ?? 'main'
    const folder = app.githubFolder ?? ''
    const { files, warnings } = await pullAppFiles(ref, branch, folder)

    const deploy = await createDeploy({
      appId: app.id,
      appSlug: app.slug,
      source: 'github',
      files,
      message: warnings.join(' ') || undefined,
      repoNote: `github.com/${ref.owner}/${ref.repo} @ ${branch}${folder ? ` /${folder}` : ''}`,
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
    const message = err instanceof Error ? err.message : 'GitHub sync failed — please try again.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
