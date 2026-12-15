import { NextResponse } from 'next/server'
import { inspectRepo, parseRepoUrl } from '@/lib/github'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// POST /api/github/inspect — look at a repo via the download CDN (no API, no rate limits)
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { repoUrl?: string; branch?: string }
    if (!body.repoUrl) {
      return NextResponse.json({ error: 'Please paste a GitHub repo link.' }, { status: 400 })
    }

    const ref = parseRepoUrl(body.repoUrl)
    if (body.branch) ref.branchHint = body.branch

    const result = await inspectRepo(ref)

    return NextResponse.json({
      repo: { owner: ref.owner, repo: ref.repo, fullName: `${ref.owner}/${ref.repo}` },
      name: ref.repo,
      availableBranches: result.availableBranches,
      branch: result.branch,
      suggestedFolder: result.suggestedFolder,
      folderHint: ref.folderHint ?? null,
      candidateFolders: buildCandidateFolders(result.allPaths),
      fileCount: result.fileCount,
      isPrivate: false, // private repos are handled by the token path in the CDN layer
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not read this repo.'
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

function buildCandidateFolders(paths: string[]): string[] {
  const set = new Set<string>()
  set.add('')
  for (const p of paths) {
    const parts = p.split('/')
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join('/')
      if (paths.includes(`${folder}/index.html`)) set.add(folder)
    }
  }
  return [...set].sort()
}
