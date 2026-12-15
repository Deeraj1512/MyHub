// Shared client-side helpers and types for MyHub

export interface AppSummary {
  id: string
  name: string
  slug: string
  description: string | null
  githubRepo: string | null
  hasIcon: boolean
  createdAt: string
  updatedAt: string
  latestVersion: number
  latestStatus: string
  latestSource: string | null
  lastDeployAt: string | null
  latestSize: number
  deployCount: number
}

export interface DeploySummary {
  id: string
  version: number
  source: string
  status: string
  fileCount: number
  totalSize: number
  message: string | null
  log: string | null
  createdAt: string
}

export interface AppDetailData {
  id: string
  name: string
  slug: string
  description: string | null
  githubRepo: string | null
  githubBranch: string | null
  githubFolder: string | null
  hasIcon: boolean
  createdAt: string
  updatedAt: string
  deploys: DeploySummary[]
}

export interface DeployResult {
  app?: { id: string; name: string; slug: string }
  deploy: { id: string; version: number; fileCount: number; totalSize: number; createdAt: string }
  warnings?: string[]
}

// What a successful publish reports back (used for "Published v3 · Oct 28, 10:45 AM" toasts)
export interface PublishInfo {
  version: number
  createdAt: string
  fileCount: number
}

// A file picked for deploy together with its path relative to the app root
export interface PickedFile {
  file: File
  path: string
}

// What the user selected to publish: a .zip archive, or a raw folder / loose files
export type UploadSelection =
  | { kind: 'zip'; file: File }
  | { kind: 'folder'; files: PickedFile[] }

// Profile picture URL of an app (404s when none is set — the UI falls back to the letter tile)
export function appIconUrl(appId: string, bust = 0): string {
  return `/api/apps/${appId}/icon${bust ? `?v=${bust}` : ''}`
}

export function isZipFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed'
}

// Build the multipart payload for /api/apps and /api/apps/[id]/deploys
export function buildUploadFormData(selection: UploadSelection, extra?: Record<string, string>): FormData {
  const fd = new FormData()
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      if (value) fd.append(key, value)
    }
  }
  if (selection.kind === 'zip') {
    fd.append('file', selection.file)
  } else {
    for (const { file, path } of selection.files) {
      // "paths" and "files" are appended in the same order and paired on the server
      fd.append('paths', path)
      fd.append('files', file, 'blob')
    }
  }
  return fd
}

// Common root folder of a set of paths ("my-site/index.html" -> "my-site"), or null
export function commonRoot(paths: string[]): string | null {
  if (paths.length === 0) return null
  const firstSegments = new Set(paths.map((p) => p.split('/')[0]))
  const allDeep = paths.every((p) => p.includes('/'))
  return firstSegments.size === 1 && allDeep ? [...firstSegments][0] : null
}

export function selectionSummary(selection: UploadSelection): { title: string; detail: string } {
  if (selection.kind === 'zip') {
    return { title: selection.file.name, detail: `${formatBytes(selection.file.size)} — ready to publish` }
  }
  const root = commonRoot(selection.files.map((f) => f.path))
  const total = selection.files.reduce((s, f) => s + f.file.size, 0)
  const title = root ? `${root}/ (folder)` : `${selection.files.length} loose files`
  return { title, detail: `${selection.files.length} files · ${formatBytes(total)} — ready to publish` }
}

export interface GithubInspectResult {
  repo: { owner: string; repo: string; fullName: string }
  name: string
  availableBranches: string[]
  branch: string
  suggestedFolder: string
  folderHint: string | null
  candidateFolders: string[]
  fileCount: number
  isPrivate: boolean
}

export interface SettingsInfo {
  hasToken: boolean
  hint: string
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`
    throw new Error(msg)
  }
  return data as T
}

// Upload with real progress percentage (XHR because fetch cannot report upload progress)
export function uploadWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress: (pct: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      let parsed: { error?: string } & Record<string, unknown> = {}
      try {
        parsed = JSON.parse(xhr.responseText)
      } catch {
        parsed = {}
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as T)
      } else {
        reject(new Error(parsed.error || `Upload failed (${xhr.status})`))
      }
    }
    xhr.onerror = () => reject(new Error('Network error during upload — please try again.'))
    xhr.send(formData)
  })
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function timeAgo(iso: string | null): string {
  if (!iso) return 'never'
  const then = new Date(iso).getTime()
  const diff = Date.now() - then
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} day${days > 1 ? 's' : ''} ago`
  return new Date(iso).toLocaleDateString()
}

// Absolute publish time, e.g. "Oct 28, 10:45 AM" — shown next to every version
export function formatPublishTime(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

// "v3 · Oct 28, 10:45 AM" — the standard publish stamp used in toasts
export function publishStamp(version: number, iso: string): string {
  return `v${version} · ${formatPublishTime(iso)}`
}

export function sourceLabel(source: string | null): string {
  if (source === 'github') return 'GitHub sync'
  if (source === 'upload') return 'Manual upload'
  if (source === 'seed') return 'Built-in'
  return 'Unknown'
}
