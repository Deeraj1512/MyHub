import { db } from '@/lib/db'
import { getMime } from './mime'
import { formatBytes } from './slug'
import type { DeployFileInput } from './zip'

export interface CreateDeployOptions {
  appId: string
  appSlug?: string
  source: 'upload' | 'github' | 'seed'
  files: DeployFileInput[]
  message?: string
  repoNote?: string // e.g. "github.com/owner/repo @ main"
}

function sourceLabel(source: string): string {
  if (source === 'github') return 'GitHub sync'
  if (source === 'upload') return 'Manual upload'
  return 'Built-in sample'
}

/**
 * Create a new version (deploy) of an app: stores every file inside the
 * database so the app survives on free hosting forever. Also builds a
 * Netlify-style deploy log from the real numbers.
 */
export async function createDeploy(opts: CreateDeployOptions) {
  const last = await db.deploy.findFirst({
    where: { appId: opts.appId },
    orderBy: { version: 'desc' },
    select: { version: true },
  })
  const version = (last?.version ?? 0) + 1
  const totalSize = opts.files.reduce((s, f) => s + f.content.byteLength, 0)

  const logLines = [
    `> Deploy started — ${sourceLabel(opts.source)}`,
    opts.repoNote ? `  Repository: ${opts.repoNote}` : null,
    `  Files received: ${opts.files.length} (${formatBytes(totalSize)})`,
    `  Storing files in MyHub database…`,
    `  Publishing version ${version}…`,
    opts.appSlug ? `  Live URL: /api/serve/${opts.appSlug}/` : null,
    opts.message ? `  Notes: ${opts.message}` : null,
    `Deploy is live! (${new Date().toLocaleString()})`,
  ].filter(Boolean) as string[]

  const deploy = await db.deploy.create({
    data: {
      appId: opts.appId,
      version,
      source: opts.source,
      status: 'ready',
      fileCount: opts.files.length,
      totalSize,
      message: opts.message ?? null,
      log: logLines.join('\n'),
      files: {
        create: opts.files.map((f) => ({
          path: f.path,
          mime: getMime(f.path),
          size: f.content.byteLength,
          content: new Uint8Array(f.content), // fresh ArrayBuffer-backed copy (Prisma Bytes)
        })),
      },
    },
    include: { files: false },
  })

  await db.app.update({
    where: { id: opts.appId },
    data: { updatedAt: new Date() },
  })

  return deploy
}

/**
 * Pick the folder inside a repo tree that contains the built site.
 * Priority: root index.html > dist > out > build > docs > public > static.
 */
export function detectRootFolder(paths: string[]): string {
  const dirs = new Set<string>()
  for (const p of paths) {
    const parts = p.split('/')
    for (let i = 1; i < parts.length; i++) {
      dirs.add(parts.slice(0, i).join('/'))
    }
  }

  if (paths.includes('index.html')) return ''
  for (const candidate of ['dist', 'out', 'build', 'docs', 'public', 'static']) {
    if (paths.includes(`${candidate}/index.html`)) return candidate
  }
  // first directory that directly contains an index.html
  for (const d of [...dirs].sort()) {
    if (paths.includes(`${d}/index.html`)) return d
  }
  return ''
}
