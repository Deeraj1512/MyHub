import AdmZip from 'adm-zip'
import { getMime } from './mime'

export interface DeployFileInput {
  path: string
  content: Buffer
}

export const LIMITS = {
  maxZipBytes: 50 * 1024 * 1024, // 50 MB zip
  maxTotalBytes: 60 * 1024 * 1024, // 60 MB extracted
  maxFileBytes: 10 * 1024 * 1024, // 10 MB single file
  maxFiles: 500,
}

// Paths that are junk and should never be deployed
function isJunk(path: string): boolean {
  if (path.endsWith('/')) return true
  const name = path.split('/').pop() ?? ''
  if (name === '.DS_Store' || name === 'Thumbs.db') return true
  if (path.startsWith('__MACOSX/') || path.includes('/__MACOSX/')) return true
  // Development junk that would bloat a deploy if someone drops a source folder
  if (path === '.git' || path.startsWith('.git/') || path.includes('/.git/')) return true
  if (path.startsWith('node_modules/') || path.includes('/node_modules/')) return true
  return false
}

// Normalize path: remove leading "./" and "/"
function cleanPath(path: string): string {
  return path.replace(/^\.?\//, '').replace(/\/+/g, '/').trim()
}

/**
 * Extract a zip buffer into a list of deploy files.
 * - Automatically strips a single wrapping root folder (my-app/index.html -> index.html)
 * - Skips junk files (__MACOSX, .DS_Store, directories)
 */
export function extractZip(buffer: Buffer): { files: DeployFileInput[]; warnings: string[] } {
  const warnings: string[] = []
  if (buffer.byteLength > LIMITS.maxZipBytes) {
    throw new Error(
      `Zip is too large (${(buffer.byteLength / 1024 / 1024).toFixed(1)} MB). Limit is 50 MB.`
    )
  }

  const zip = new AdmZip(buffer)
  const entries = zip.getEntries()

  // Detect a single common root folder and strip it
  const activeNames = entries
    .filter((e) => !e.isDirectory && !isJunk(e.entryName))
    .map((e) => cleanPath(e.entryName))
    .filter(Boolean)

  let stripPrefix = ''
  if (activeNames.length > 0) {
    const firstSegments = new Set(activeNames.map((p) => p.split('/')[0]))
    const allDeep = activeNames.every((p) => p.includes('/'))
    if (firstSegments.size === 1 && allDeep) {
      stripPrefix = `${[...firstSegments][0]}/`
    }
  }

  const files: DeployFileInput[] = []
  let total = 0

  for (const entry of entries) {
    if (entry.isDirectory) continue
    let path = cleanPath(entry.entryName)
    if (isJunk(path)) continue
    if (stripPrefix && path.startsWith(stripPrefix)) {
      path = path.slice(stripPrefix.length)
    }
    if (!path) continue

    const content = entry.getData()
    if (content.byteLength > LIMITS.maxFileBytes) {
      warnings.push(`Skipped "${path}" — larger than 10 MB`)
      continue
    }
    total += content.byteLength
    if (total > LIMITS.maxTotalBytes) {
      throw new Error('Extracted app is too large. Limit is 60 MB total.')
    }
    if (files.length >= LIMITS.maxFiles) {
      throw new Error(`Too many files. Limit is ${LIMITS.maxFiles} files per app.`)
    }

    files.push({ path, content })
  }

  if (files.length === 0) {
    throw new Error('The zip is empty — no usable files found inside.')
  }
  if (!files.some((f) => f.path === 'index.html')) {
    warnings.push('No index.html found at the top level — the app may not open correctly.')
  }

  return { files, warnings }
}

export function totalSizeOf(files: DeployFileInput[]): number {
  return files.reduce((sum, f) => sum + f.content.byteLength, 0)
}

/**
 * Prepare a batch of loose files (direct folder upload, no zip) for deploy.
 * Same rules as extractZip: strip a single common root folder, skip junk
 * (.DS_Store, .git, node_modules…), enforce limits, warn about index.html.
 */
export function prepareLooseFiles(
  entries: { path: string; content: Buffer }[]
): { files: DeployFileInput[]; warnings: string[] } {
  const warnings: string[] = []

  if (entries.length > LIMITS.maxFiles) {
    throw new Error(`Too many files. Limit is ${LIMITS.maxFiles} files per app.`)
  }

  const cleaned = entries
    .map((e) => ({ ...e, path: cleanPath(e.path) }))
    .filter((e) => e.path && !isJunk(e.path))

  // Detect a single common root folder and strip it (my-folder/index.html -> index.html)
  let stripPrefix = ''
  if (cleaned.length > 0) {
    const firstSegments = new Set(cleaned.map((e) => e.path.split('/')[0]))
    const allDeep = cleaned.every((e) => e.path.includes('/'))
    if (firstSegments.size === 1 && allDeep) {
      stripPrefix = `${[...firstSegments][0]}/`
    }
  }

  const files: DeployFileInput[] = []
  let total = 0
  let skippedJunk = 0

  for (const entry of cleaned) {
    let path = stripPrefix && entry.path.startsWith(stripPrefix) ? entry.path.slice(stripPrefix.length) : entry.path
    if (!path) continue

    if (entry.content.byteLength > LIMITS.maxFileBytes) {
      warnings.push(`Skipped "${path}" — larger than 10 MB`)
      skippedJunk++
      continue
    }
    total += entry.content.byteLength
    if (total > LIMITS.maxTotalBytes) {
      throw new Error('The folder is too large. Limit is 60 MB total.')
    }

    files.push({ path, content: entry.content })
  }

  if (skippedJunk > 0 && files.length === 0) {
    throw new Error('Every file in the folder was skipped (too large). Limits: 10 MB per file.')
  }
  if (files.length === 0) {
    throw new Error('The folder is empty — no usable files found inside.')
  }
  if (!files.some((f) => f.path === 'index.html')) {
    warnings.push('No index.html found at the top level — the app may not open correctly.')
  }

  return { files, warnings }
}

export function mimeOf(files: DeployFileInput[]): void {
  // helper kept for clarity in future use
  files.forEach((f) => getMime(f.path))
}
