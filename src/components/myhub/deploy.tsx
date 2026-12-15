'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertCircle,
  CheckCircle2,
  FolderGit2,
  Github,
  KeyRound,
  Loader2,
  Rocket,
  Search,
  Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { DropZone } from './drop-zone'
import {
  buildUploadFormData,
  commonRoot,
  fetchJson,
  selectionSummary,
  uploadWithProgress,
  type AppSummary,
  type DeployResult,
  type GithubInspectResult,
  type PublishInfo,
  type SettingsInfo,
  type UploadSelection,
} from '@/lib/client-utils'

interface DeployViewProps {
  apps: AppSummary[]
  initialTab?: 'upload' | 'github'
  onDone: (appId: string, published?: PublishInfo) => void
  onError: (message: string) => void
  onWarn: (message: string) => void
}

export function DeployView({ apps, initialTab = 'upload', onDone, onError, onWarn }: DeployViewProps) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <Tabs defaultValue={initialTab} className="space-y-6">
        <TabsList className="grid w-full max-w-md grid-cols-2 h-11">
          <TabsTrigger value="upload" className="gap-1.5">
            <Upload className="size-4" aria-hidden /> Upload
          </TabsTrigger>
          <TabsTrigger value="github" className="gap-1.5">
            <Github className="size-4" aria-hidden /> GitHub repo
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upload">
          <UploadPanel onDone={onDone} onError={onError} onWarn={onWarn} />
        </TabsContent>

        <TabsContent value="github">
          <GithubPanel apps={apps} onDone={onDone} onError={onError} onWarn={onWarn} />
        </TabsContent>
      </Tabs>
    </motion.div>
  )
}

// ---------------- Upload ----------------

function UploadPanel({ onDone, onError, onWarn }: Pick<DeployViewProps, 'onDone' | 'onError' | 'onWarn'>) {
  const [name, setName] = useState('')
  const [selection, setSelection] = useState<UploadSelection | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)

  const handleSelected = (sel: UploadSelection) => {
    setSelection(sel)
    // Prefill the app name from the folder name (my-site/… → "my-site") when empty
    if (sel.kind === 'folder' && !name.trim()) {
      const root = commonRoot(sel.files.map((f) => f.path))
      if (root) setName(root)
    }
  }

  const publish = async () => {
    if (!selection) {
      onError('Choose an app first — drag your folder or zip into the box, or click to browse.')
      return
    }
    setBusy(true)
    setProgress(0)
    try {
      const fd = buildUploadFormData(selection, { name: name.trim() })
      const result = await uploadWithProgress<DeployResult>('/api/apps', fd, setProgress)
      if (result.warnings && result.warnings.length > 0) onWarn(result.warnings.join(' '))
      onDone(result.app?.id ?? '', result.deploy)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-teal-100">
      <CardHeader>
        <CardTitle>Publish a folder or a zip</CardTitle>
        <CardDescription>
          Drag your app&apos;s folder straight in — no zipping needed. Prefer a zip? That works too.
          MyHub stores it inside its own database, so it stays online on free hosting forever.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="app-name">App name (optional — taken from the folder or zip name if empty)</Label>
          <Input
            id="app-name"
            placeholder="e.g. Blueprint, Wave, Prompt Optimizer…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </div>

        {selection && !busy && (
          <Alert className="border-teal-200 bg-teal-50/60">
            <CheckCircle2 className="size-4 text-teal-700" />
            <AlertTitle>{selectionSummary(selection).title}</AlertTitle>
            <AlertDescription>{selectionSummary(selection).detail}</AlertDescription>
          </Alert>
        )}

        {!selection && <DropZone onSelected={handleSelected} disabled={busy} />}

        {busy && (
          <div className="space-y-2">
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>Uploading & publishing…</span>
              <span>{progress}%</span>
            </div>
            <Progress value={progress} />
          </div>
        )}

        <Button onClick={publish} disabled={busy || !selection} size="lg" className="w-full sm:w-auto bg-teal-700 hover:bg-teal-800 text-white">
          {busy ? <Loader2 className="size-4 mr-2 animate-spin" /> : <Rocket className="size-4 mr-2" aria-hidden />}
          {busy ? 'Publishing…' : 'Publish app'}
        </Button>
      </CardContent>
    </Card>
  )
}

// ---------------- GitHub ----------------

// Radix Select forbids empty string values — repo root is stored as '' so we map it
const ROOT_SENTINEL = '__root__'

function GithubPanel({ apps, onDone, onError, onWarn }: Pick<DeployViewProps, 'apps' | 'onDone' | 'onError' | 'onWarn'>) {
  const [repoUrl, setRepoUrl] = useState('')
  const [inspecting, setInspecting] = useState(false)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const [info, setInfo] = useState<GithubInspectResult | null>(null)
  const [branch, setBranch] = useState('')
  const [folder, setFolder] = useState('')
  const [appName, setAppName] = useState('')
  const [targetApp, setTargetApp] = useState('new')
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)

  // token settings
  const [showToken, setShowToken] = useState(false)
  const [tokenValue, setTokenValue] = useState('')
  const [tokenInfo, setTokenInfo] = useState<SettingsInfo | null>(null)
  const [savingToken, setSavingToken] = useState(false)

  useEffect(() => {
    fetchJson<SettingsInfo>('/api/settings')
      .then(setTokenInfo)
      .catch(() => {})
  }, [])

  const inspect = async (branchOverride?: string) => {
    if (!repoUrl.trim()) {
      setInspectError('Paste your GitHub repo link first, e.g. https://github.com/you/my-app')
      return
    }
    setInspecting(true)
    setInspectError(null)
    setPublishError(null)
    try {
      const data = await fetchJson<GithubInspectResult>('/api/github/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl: repoUrl.trim(), branch: branchOverride || undefined }),
      })
      setInfo(data)
      setBranch(data.branch)
      setFolder(data.folderHint ?? data.suggestedFolder)
      setAppName((prev) => prev || data.name)
    } catch (e) {
      setInfo(null)
      setInspectError(e instanceof Error ? e.message : 'Could not read this repo')
    } finally {
      setInspecting(false)
    }
  }

  const changeBranch = (b: string) => {
    setBranch(b)
    void inspect(b)
  }

  const publish = async () => {
    if (!info) return
    setPublishing(true)
    setPublishError(null)
    try {
      const body: Record<string, string> = { repoUrl: repoUrl.trim(), branch, folder }
      if (targetApp !== 'new') {
        body.appId = targetApp
      } else {
        body.name = appName.trim()
      }
      const result = await fetchJson<DeployResult>('/api/github/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (result.warnings && result.warnings.length > 0) onWarn(result.warnings.join(' '))
      onDone(result.app?.id ?? '', result.deploy)
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : 'GitHub publish failed')
    } finally {
      setPublishing(false)
    }
  }

  const saveToken = async () => {
    setSavingToken(true)
    try {
      const data = await fetchJson<SettingsInfo>('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenValue }),
      })
      setTokenInfo(data)
      setTokenValue('')
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save token')
    } finally {
      setSavingToken(false)
    }
  }

  return (
    <Card className="border-teal-100">
      <CardHeader>
        <CardTitle>Publish from GitHub</CardTitle>
        <CardDescription>
          Paste a public repo link. MyHub reads the built files (like a dist/ folder or gh-pages branch) and
          publishes them. After that, one click on “Sync” pulls the latest version any time you push updates.
          Tip: deep links like github.com/you/repo/tree/main/dist also work.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            placeholder="https://github.com/you/your-app"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && inspect()}
            disabled={inspecting || publishing}
            aria-label="GitHub repository URL"
          />
          <Button onClick={() => inspect()} disabled={inspecting || publishing} className="bg-teal-700 hover:bg-teal-800 text-white shrink-0">
            {inspecting ? <Loader2 className="size-4 mr-2 animate-spin" /> : <Search className="size-4 mr-2" aria-hidden />}
            {inspecting ? 'Reading repo…' : 'Check repo'}
          </Button>
        </div>

        {inspectError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Could not read this repo</AlertTitle>
            <AlertDescription>{inspectError}</AlertDescription>
          </Alert>
        )}

        {info && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <div className="rounded-xl border bg-muted/30 p-4 flex items-start gap-3">
              <FolderGit2 className="size-8 text-teal-700 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate">{info.repo.fullName}</p>
                <p className="text-sm text-muted-foreground">{info.fileCount} files on branch “{info.branch}”</p>
                <Badge variant="outline" className="mt-2 text-teal-700 border-teal-300">
                  ready to publish
                </Badge>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Branch</Label>
                <Select value={branch} onValueChange={changeBranch} disabled={publishing || inspecting}>
                  <SelectTrigger aria-label="Branch">
                    <SelectValue placeholder="Pick a branch" />
                  </SelectTrigger>
                  <SelectContent>
                    {info.availableBranches.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Changing the branch re-checks the repo.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Folder with the built app</Label>
                {info.candidateFolders.length > 0 ? (
                  <Select
                    value={folder === '' ? ROOT_SENTINEL : folder}
                    onValueChange={(v) => setFolder(v === ROOT_SENTINEL ? '' : v)}
                    disabled={publishing}
                  >
                    <SelectTrigger aria-label="Built folder">
                      <SelectValue placeholder="Pick a folder" />
                    </SelectTrigger>
                    <SelectContent>
                      {info.candidateFolders.map((f) => (
                        <SelectItem key={f || ROOT_SENTINEL} value={f || ROOT_SENTINEL}>
                          {f === '' ? '/ (repo root)' : `/${f}`}
                          {f === info.suggestedFolder ? ' ✓' : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="dist" disabled={publishing} />
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Publish as</Label>
                <Select value={targetApp} onValueChange={setTargetApp} disabled={publishing}>
                  <SelectTrigger aria-label="Publish target">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">A brand-new app</SelectItem>
                    {apps.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        Update existing: {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {targetApp === 'new' && (
                <div className="space-y-2">
                  <Label htmlFor="gh-app-name">App name</Label>
                  <Input
                    id="gh-app-name"
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="My app"
                    disabled={publishing}
                  />
                </div>
              )}
            </div>

            {publishError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertTitle>Publish failed</AlertTitle>
                <AlertDescription>{publishError}</AlertDescription>
              </Alert>
            )}

            <Button onClick={publish} disabled={publishing} size="lg" className="w-full sm:w-auto bg-teal-700 hover:bg-teal-800 text-white">
              {publishing ? <Loader2 className="size-4 mr-2 animate-spin" /> : <Rocket className="size-4 mr-2" aria-hidden />}
              {publishing ? 'Downloading & publishing…' : 'Publish from GitHub'}
            </Button>
          </motion.div>
        )}

        {/* Token section */}
        <div className="border-t pt-4">
          <button
            type="button"
            onClick={() => setShowToken((v) => !v)}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-teal-700 transition-colors"
            aria-expanded={showToken}
          >
            <KeyRound className="size-4" aria-hidden />
            GitHub token (optional — for private repos and higher limits)
            <span className="text-xs">{showToken ? '▲' : '▼'}</span>
          </button>

          {showToken && (
            <div className="mt-3 space-y-3 rounded-xl border bg-muted/20 p-4">
              <p className="text-xs text-muted-foreground">
                {tokenInfo?.hasToken
                  ? `Token ${tokenInfo.hint}. MyHub will use it automatically for private repos.`
                  : 'No token yet — MyHub reads public repos without one. Create a token at github.com/settings/tokens (permission needed: Contents → Read-only) and paste it here.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="password"
                  value={tokenValue}
                  onChange={(e) => setTokenValue(e.target.value)}
                  placeholder="ghp_… or github_pat_…"
                  disabled={savingToken}
                  aria-label="GitHub token"
                />
                <Button variant="outline" onClick={saveToken} disabled={savingToken || !tokenValue.trim()} className="shrink-0">
                  {savingToken ? <Loader2 className="size-4 mr-2 animate-spin" /> : null}
                  Save token
                </Button>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
