import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import https from 'node:https'
import tarStream, { type Header as TarHeader } from 'tar-stream'
import { db } from '@/lib/db'
import { detectRootFolder } from './deploy'
import { LIMITS, type DeployFileInput } from './zip'

/**
 * GitHub engine v2 — no API calls at all.
 *
 * The GitHub REST API limits unauthenticated requests to 60/hour per IP, which
 * breaks on shared networks. Instead, MyHub downloads repo archives straight
 * from codeload.github.com (the download CDN) which has no such limit, and
 * parses the tar.gz in memory. An optional user token (Settings) unlocks
 * private repos.
 *
 * Network layer: uses Node's native https module (NOT global fetch) because
 * Next.js patches fetch and its wrapper breaks HEAD requests in route handlers.
 */

const CODELOAD = 'https://codeload.github.com'
export const MAX_TARBALL_BYTES = 150 * 1024 * 1024 // 150 MB archive cap
const MAX_TOTAL_ENTRIES = 20000

export interface RepoRef {
  owner: string
  repo: string
  branchHint?: string
  folderHint?: string
}

// Accepts "owner/repo", https://github.com/owner/repo, with or without .git,
// and even deep links like github.com/owner/repo/tree/main/dist
export function parseRepoUrl(input: string): RepoRef {
  let s = input.trim().replace(/\.git$/, '').replace(/\/+$/, '')
  const deep = s.match(/github\.com[/:]([^/]+)\/([^/#?]+)(?:\/tree\/([^/#?]+)(?:\/([^#?]+))?)?/)
  if (deep) {
    const ref: RepoRef = { owner: deep[1], repo: deep[2].replace(/\.git$/, '') }
    if (deep[3]) ref.branchHint = deep[3]
    if (deep[4]) ref.folderHint = deep[4].replace(/\/+$/, '')
    return ref
  }
  const m = s.match(/github\.com[/:]([^/]+)\/([^/#?]+)/)
  if (m) return { owner: m[1], repo: m[2] }
  const simple = s.match(/^([\w.-]+)\/([\w.-]+)$/)
  if (simple) return { owner: simple[1], repo: simple[2] }
  throw new Error('Please paste a valid GitHub repo link like https://github.com/owner/repo')
}

async function authHeaders(): Promise<Record<string, string>> {
  const h: Record<string, string> = {
    'User-Agent': 'MyHub-Personal-Host',
    Accept: '*/*',
  }
  const s = await db.setting.findUnique({ where: { id: 'main' } })
  const token = s?.githubToken?.trim()
  if (token) h.Authorization = `Bearer ${token}`
  return h
}

// --- Native https layer (bypasses Next.js fetch patch) ---

interface HttpResult {
  status: number
  location?: string
  body: Buffer
}

function httpsRequest(
  url: string,
  method: 'HEAD' | 'GET',
  headers: Record<string, string>,
  maxBytes: number
): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method, headers, timeout: 30000 },
      (res) => {
        const status = res.statusCode ?? 0
        if (method === 'HEAD' || (status >= 300 && status < 400)) {
          res.resume() // drain nothing, just close
          resolve({ status, location: res.headers.location, body: Buffer.alloc(0) })
          return
        }
        const chunks: Buffer[] = []
        let total = 0
        res.on('data', (c: Buffer) => {
          total += c.byteLength
          if (total > maxBytes) {
            req.destroy()
            reject(new Error(`Download is larger than ${Math.round(maxBytes / 1024 / 1024)} MB — too big for MyHub to pull. Upload the built zip instead.`))
            return
          }
          chunks.push(c)
        })
        res.on('end', () => resolve({ status, body: Buffer.concat(chunks) }))
        res.on('error', (e) => reject(e))
      }
    )
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('GitHub took too long to respond. Please try again.'))
    })
    req.on('error', (e) => reject(new Error(`Could not reach GitHub (${e.message}). Check your connection and try again.`)))
    req.end()
  })
}

async function requestFollowingRedirects(
  url: string,
  method: 'HEAD' | 'GET',
  headers: Record<string, string>,
  maxBytes: number
): Promise<HttpResult> {
  let current = url
  for (let hop = 0; hop < 4; hop++) {
    const res = await httpsRequest(current, method, headers, maxBytes)
    if (res.status >= 300 && res.status < 400 && res.location) {
      current = new URL(res.location, current).toString()
      continue
    }
    return res
  }
  throw new Error('GitHub redirected too many times. Please try again.')
}

// --- Public API ---

// Cheap branch existence check against the download CDN
export async function branchExists(ref: RepoRef, branch: string): Promise<boolean> {
  try {
    const headers = await authHeaders()
    const res = await requestFollowingRedirects(
      `${CODELOAD}/${ref.owner}/${ref.repo}/tar.gz/refs/heads/${encodeURIComponent(branch)}`,
      'HEAD',
      headers,
      0
    )
    return res.status >= 200 && res.status < 300
  } catch {
    return false
  }
}

function friendlyFetchError(status: number, ref: RepoRef): string {
  if (status === 404) {
    return `Repository or branch not found: github.com/${ref.owner}/${ref.repo}. Check the link and the branch name.`
  }
  if (status === 401) {
    return 'This repo is private. Add a GitHub token in the "GitHub token" section below the repo field to unlock it.'
  }
  if (status === 403) {
    return 'GitHub refused the download (403). If this repo is private, add a token; otherwise try again in a minute.'
  }
  return `GitHub download failed with status ${status}. Please try again.`
}

// Download the archive with a hard size cap
async function downloadTarball(ref: RepoRef, branch: string): Promise<Buffer> {
  const url = `${CODELOAD}/${ref.owner}/${ref.repo}/tar.gz/refs/heads/${encodeURIComponent(branch)}`
  const res = await requestFollowingRedirects(url, 'GET', await authHeaders(), MAX_TARBALL_BYTES)
  if (res.status < 200 || res.status >= 300) throw new Error(friendlyFetchError(res.status, ref))
  if (res.body.byteLength === 0) throw new Error('GitHub returned an empty archive. Try again.')
  return res.body
}

interface TarResult {
  allPaths: string[] // every file path (root folder stripped)
  files: DeployFileInput[] // contents collected in 'content' mode (empty in 'paths' mode)
  warnings: string[]
}

// Parse the tar.gz: 'paths' mode lists files, 'content' mode collects only files under prefix
async function parseTarGz(gz: Buffer, mode: 'paths' | 'content', prefix: string): Promise<TarResult> {
  const allPaths: string[] = []
  const files: DeployFileInput[] = []
  const warnings: string[] = []
  let totalContent = 0
  let entries = 0

  const extract = tarStream.extract()
  const gunzip = createGunzip()

  const done = new Promise<void>((resolve, reject) => {
    extract.on('finish', () => resolve())
    extract.on('error', (e: Error) => reject(new Error(`Could not read the repo archive: ${e.message}`)))
    gunzip.on('error', () => reject(new Error('Could not unpack the repo archive (not a valid repo download).')))
  })

  extract.on(
    'entry',
    (header: TarHeader, entryStream, next: (error?: Error | null) => void) => {
      entries++
      if (entries > MAX_TOTAL_ENTRIES) {
        entryStream.resume()
        next()
        return
      }
      // Strip the wrapping root folder the archive always has (repo-main/...)
      const raw = header.name.replace(/^\.?\//, '')
      const stripped = raw.includes('/') ? raw.slice(raw.indexOf('/') + 1) : raw

      if (!stripped || header.type !== 'file' || stripped.startsWith('__MACOSX/')) {
        entryStream.resume()
        next()
        return
      }
      const name = stripped.split('/').pop() ?? ''
      if (name === '.DS_Store' || name === 'Thumbs.db') {
        entryStream.resume()
        next()
        return
      }

      if (mode === 'paths') {
        allPaths.push(stripped)
        entryStream.resume()
        next()
        return
      }

      // content mode — only keep files under the chosen folder
      const inFolder = prefix === '' || stripped.startsWith(`${prefix}/`)
      if (!inFolder) {
        entryStream.resume()
        next()
        return
      }

      const chunks: Buffer[] = []
      let size = 0
      entryStream.on('data', (chunk) => {
        const c = chunk as Buffer
        size += c.byteLength
        if (size <= LIMITS.maxFileBytes) chunks.push(c)
      })
      entryStream.on('end', () => {
        const rel = prefix === '' ? stripped : stripped.slice(prefix.length + 1)
        if (!rel) {
          next()
          return
        }
        if (size > LIMITS.maxFileBytes) {
          warnings.push(`Skipped "${rel}" — larger than 10 MB`)
          next()
          return
        }
        totalContent += size
        if (totalContent > LIMITS.maxTotalBytes) {
          warnings.push('Stopped — folder is larger than 60 MB.')
          entryStream.resume()
          next()
          return
        }
        if (files.length < 400) {
          allPaths.push(stripped)
          files.push({ path: rel, content: Buffer.concat(chunks) })
        } else if (files.length === 400) {
          warnings.push('Stopped at 400 files — folder is too big.')
        }
        next()
      })
      entryStream.on('error', () => next())
    }
  )

  Readable.from(gz).pipe(gunzip).pipe(extract)
  await done

  return { allPaths, files, warnings }
}

export interface InspectResult {
  branch: string
  availableBranches: string[]
  allPaths: string[]
  suggestedFolder: string
  fileCount: number
}

/**
 * Look at a repo without any API: probe common branches on the CDN, download
 * the best one and list its files to find the built site.
 */
export async function inspectRepo(ref: RepoRef): Promise<InspectResult> {
  const defaults = ['main', 'master', 'gh-pages']
  const candidates = ref.branchHint
    ? [ref.branchHint, ...defaults.filter((b) => b !== ref.branchHint)]
    : defaults

  const availableBranches: string[] = []
  for (const b of candidates) {
    if (availableBranches.includes(b)) continue
    if (await branchExists(ref, b)) availableBranches.push(b)
  }

  if (availableBranches.length === 0) {
    throw new Error(
      `Could not find branches (${candidates.join(', ')}) on github.com/${ref.owner}/${ref.repo}. ` +
        'If it uses a custom branch name, paste the link with /tree/<branch> at the end.'
    )
  }

  // Pick branch: explicit hint first, else gh-pages (usually built output), else main/master
  const branch = ref.branchHint && availableBranches.includes(ref.branchHint)
    ? ref.branchHint
    : availableBranches.includes('gh-pages')
      ? 'gh-pages'
      : availableBranches[0]

  const gz = await downloadTarball(ref, branch)
  const { allPaths } = await parseTarGz(gz, 'paths', '')

  const hasIndex = allPaths.some((p) => p === 'index.html' || p.endsWith('/index.html'))
  if (!hasIndex) {
    throw new Error(
      `No built files (index.html) found on branch "${branch}". If this repo only has source code, ` +
        'build it and upload the zip instead — or try another branch like gh-pages.'
    )
  }

  return { branch, availableBranches, allPaths, suggestedFolder: detectRootFolder(allPaths), fileCount: allPaths.length }
}

/**
 * Download the repo archive and collect every file under `folder` as deployable files.
 */
export async function pullAppFiles(ref: RepoRef, branch: string, folder: string): Promise<{
  files: DeployFileInput[]
  warnings: string[]
}> {
  const gz = await downloadTarball(ref, branch)
  const { files, warnings } = await parseTarGz(gz, 'content', folder)

  if (files.length === 0) {
    throw new Error(`No files found under "${folder || '/'}" on branch "${branch}".`)
  }
  if (!files.some((f) => f.path === 'index.html')) {
    throw new Error(
      'No index.html inside this folder. This repo looks like source code only — build it and upload the zip, ' +
        'or point MyHub at the built folder (dist/out/build/docs/gh-pages).'
    )
  }
  return { files, warnings }
}
