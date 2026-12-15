'use client'

import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Camera,
  Copy,
  ExternalLink,
  Github,
  Loader2,
  RefreshCw,
  Rocket,
  Save,
  Settings2,
  Terminal,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { DropZone } from './drop-zone'
import { AppAvatar } from './app-avatar'
import {
  buildUploadFormData,
  fetchJson,
  formatBytes,
  formatPublishTime,
  isZipFile,
  sourceLabel,
  timeAgo,
  uploadWithProgress,
  type AppDetailData,
  type DeployResult,
  type PublishInfo,
  type UploadSelection,
} from '@/lib/client-utils'

interface DetailViewProps {
  appId: string
  onBack: () => void
  onOpenApp: (appId: string) => void
  onChanged: () => void
  onPublished: (info: PublishInfo) => void
  onError: (message: string) => void
  onWarn: (message: string) => void
}

export function DetailView({ appId, onBack, onOpenApp, onChanged, onPublished, onError, onWarn }: DetailViewProps) {
  const [app, setApp] = useState<AppDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [openLogs, setOpenLogs] = useState<Set<string>>(new Set())

  // profile pic state
  const iconInputRef = useRef<HTMLInputElement>(null)
  const [picBust, setPicBust] = useState(0)
  const [picBusy, setPicBusy] = useState(false)
  const [picSaved, setPicSaved] = useState(false)

  // site settings state
  const [editName, setEditName] = useState('')
  const [editSlug, setEditSlug] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsSaved, setSettingsSaved] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await fetchJson<{ app: AppDetailData }>(`/api/apps/${appId}`)
      setApp(data.app)
      setEditName(data.app.name)
      setEditSlug(data.app.slug)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not load this app')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [appId])

  const liveUrl = app ? `/api/serve/${app.slug}/` : ''
  const latestDeploy = app?.deploys[0]

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${liveUrl}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      onError('Could not copy — your browser blocked clipboard access.')
    }
  }

  const updateVersion = async (selection: UploadSelection) => {
    if (!app) return
    if (selection.kind === 'zip' && !isZipFile(selection.file)) {
      onError('Please choose a .zip file or a folder.')
      return
    }
    setUploading(true)
    try {
      const fd = buildUploadFormData(selection)
      const result = await uploadWithProgress<DeployResult>(`/api/apps/${app.id}/deploys`, fd, () => {})
      if (result.warnings && result.warnings.length > 0) onWarn(result.warnings.join(' '))
      await load()
      onChanged()
      onPublished(result.deploy)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const sync = async () => {
    if (!app) return
    setSyncing(true)
    try {
      const result = await fetchJson<DeployResult>(`/api/apps/${app.id}/sync`, { method: 'POST' })
      if (result.warnings && result.warnings.length > 0) onWarn(result.warnings.join(' '))
      await load()
      onChanged()
      onPublished(result.deploy)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'GitHub sync failed')
    } finally {
      setSyncing(false)
    }
  }

  const saveSettings = async () => {
    if (!app) return
    setSavingSettings(true)
    setSettingsSaved(false)
    try {
      const data = await fetchJson<{ app: { slug: string }; slugChanged: boolean }>(`/api/apps/${app.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editName, slug: editSlug }),
      })
      await load()
      onChanged()
      setSettingsSaved(true)
      if (data.slugChanged) {
        onWarn('The live link changed — anyone with the old link will need the new one.')
        setTimeout(() => setSettingsSaved(false), 2500)
      } else {
        setTimeout(() => setSettingsSaved(false), 2000)
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save settings')
    } finally {
      setSavingSettings(false)
    }
  }

  const remove = async () => {
    if (!app) return
    try {
      await fetchJson(`/api/apps/${app.id}`, { method: 'DELETE' })
      onChanged()
      onBack()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Delete failed')
    }
  }

  const toggleLog = (deployId: string) => {
    setOpenLogs((prev) => {
      const next = new Set(prev)
      if (next.has(deployId)) next.delete(deployId)
      else next.add(deployId)
      return next
    })
  }

  const uploadIcon = async (file: File) => {
    if (!app) return
    setPicBusy(true)
    try {
      const fd = new FormData()
      fd.append('icon', file)
      await fetchJson(`/api/apps/${app.id}/icon`, { method: 'PUT', body: fd })
      setApp((prev) => (prev ? { ...prev, hasIcon: true } : prev))
      setPicBust((b) => b + 1)
      onChanged()
      setPicSaved(true)
      setTimeout(() => setPicSaved(false), 2500)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not set the profile pic')
    } finally {
      setPicBusy(false)
    }
  }

  const removeIcon = async () => {
    if (!app) return
    setPicBusy(true)
    try {
      await fetchJson(`/api/apps/${app.id}/icon`, { method: 'DELETE' })
      setApp((prev) => (prev ? { ...prev, hasIcon: false } : prev))
      setPicBust((b) => b + 1)
      onChanged()
      setPicSaved(true)
      setTimeout(() => setPicSaved(false), 2500)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not remove the profile pic')
    } finally {
      setPicBusy(false)
    }
  }

  if (loading || !app) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    )
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="space-y-6">
      <div>
        <Button variant="ghost" onClick={onBack} className="pl-2 -ml-2 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4 mr-1.5" aria-hidden />
          Back to dashboard
        </Button>
      </div>

      {/* App header */}
      <Card className="border-teal-100">
        <CardContent className="p-6 flex flex-col lg:flex-row lg:items-center gap-5">
          <div className="flex flex-1 min-w-0 items-start gap-4">
            {/* Profile pic */}
            <div className="relative group shrink-0">
              <button
                type="button"
                onClick={() => iconInputRef.current?.click()}
                disabled={picBusy}
                className="block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                aria-label={app.hasIcon ? `Change profile pic of ${app.name}` : `Set a profile pic for ${app.name}`}
              >
                <AppAvatar
                  appId={app.id}
                  name={app.name}
                  hasIcon={app.hasIcon}
                  bust={picBust}
                  className="size-16 sm:size-20 rounded-2xl"
                  textClassName="text-2xl sm:text-3xl"
                />
                <span className="absolute inset-0 rounded-2xl bg-teal-950/60 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex flex-col items-center justify-center pointer-events-none">
                  {picBusy ? (
                    <Loader2 className="size-5 animate-spin" aria-hidden />
                  ) : (
                    <>
                      <Camera className="size-5" aria-hidden />
                      <span className="text-[10px] font-medium mt-0.5">{app.hasIcon ? 'Change' : 'Add pic'}</span>
                    </>
                  )}
                </span>
              </button>
              {app.hasIcon && (
                <button
                  type="button"
                  onClick={removeIcon}
                  disabled={picBusy}
                  title="Remove profile pic"
                  aria-label={`Remove profile pic of ${app.name}`}
                  className="absolute -top-2 -right-2 size-6 rounded-full bg-background border shadow-sm flex items-center justify-center text-muted-foreground hover:text-red-600 hover:border-red-300 transition-colors"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
              <input
                ref={iconInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = '' // allow re-picking the same file later
                  if (file) void uploadIcon(file)
                }}
              />
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold truncate">{app.name}</h2>
                <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-100">
                  <span className="size-1.5 rounded-full bg-emerald-500 mr-1" aria-hidden />
                  Live · v{app.deploys[0]?.version ?? 0}
                </Badge>
                {app.githubRepo && (
                  <Badge variant="outline" className="text-teal-700 border-teal-300">
                    <Github className="size-3 mr-1" aria-hidden />
                    {app.githubRepo}
                  </Badge>
                )}
              </div>
              <button
                onClick={copyUrl}
                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-teal-700 transition-colors font-mono bg-muted/50 px-2 py-1 rounded-md"
                aria-label="Copy live URL"
              >
                {copied ? <CheckCircle2 className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                {liveUrl}
              </button>
              {latestDeploy && (
                <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                  <Rocket className="size-3.5 text-teal-600" aria-hidden />
                  <span>
                    Last publish: <span className="font-semibold text-foreground">v{latestDeploy.version}</span>
                    {' \u00b7 '}
                    {formatPublishTime(latestDeploy.createdAt)} ({timeAgo(latestDeploy.createdAt)})
                    {' \u00b7 '}
                    via {sourceLabel(latestDeploy.source)}
                  </span>
                </p>
              )}
              {picSaved && (
                <p className="text-xs text-emerald-700 flex items-center gap-1" role="status">
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  Profile pic updated
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onOpenApp(app.id)} className="bg-teal-700 hover:bg-teal-800 text-white">
              <ExternalLink className="size-4 mr-1.5" aria-hidden />
              Open app
            </Button>
            {app.githubRepo && (
              <Button variant="outline" onClick={sync} disabled={syncing}>
                {syncing ? <Loader2 className="size-4 mr-1.5 animate-spin" /> : <RefreshCw className="size-4 mr-1.5" aria-hidden />}
                {syncing ? 'Syncing…' : 'Sync from GitHub'}
              </Button>
            )}
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200">
                  <Trash2 className="size-4 mr-1.5" aria-hidden />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete “{app.name}”?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the app and all its saved versions from MyHub. There is no undo — make sure you
                    still have the files somewhere else first.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={remove} className="bg-red-600 hover:bg-red-700 text-white">
                    Yes, delete everything
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardContent>
      </Card>

      {/* Update version */}
      <Card>
        <CardHeader>
          <CardTitle>Update version</CardTitle>
          <CardDescription>
            Drop a new zip or folder and MyHub publishes it as the next version, with the time stamped below.
            The old versions stay in history, so nothing is ever lost.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DropZone onSelected={updateVersion} compact busy={uploading} title={uploading ? 'Publishing new version…' : undefined} />
        </CardContent>
      </Card>

      {/* Site settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings2 className="size-4 text-teal-700" aria-hidden />
            Site settings
          </CardTitle>
          <CardDescription>Change the app name or its web address — just like Netlify&apos;s “Change site name”.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="settings-name">App name</Label>
              <Input
                id="settings-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                disabled={savingSettings}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="settings-slug">Web address (URL name)</Label>
              <div className="flex items-center">
                <span className="text-xs text-muted-foreground font-mono bg-muted px-2 py-2.5 rounded-l-md border border-r-0 border-input truncate max-w-28">
                  …/serve/
                </span>
                <Input
                  id="settings-slug"
                  value={editSlug}
                  onChange={(e) => setEditSlug(e.target.value)}
                  disabled={savingSettings}
                  className="rounded-l-none font-mono"
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={saveSettings} disabled={savingSettings} className="bg-teal-700 hover:bg-teal-800 text-white">
              {savingSettings ? <Loader2 className="size-4 mr-1.5 animate-spin" /> : <Save className="size-4 mr-1.5" aria-hidden />}
              {savingSettings ? 'Saving…' : 'Save settings'}
            </Button>
            {settingsSaved && (
              <span className="text-sm text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="size-4" aria-hidden /> Saved
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Version history */}
      <Card>
        <CardHeader>
          <CardTitle>Version history</CardTitle>
          <CardDescription>
            {app.deploys.length} version{app.deploys.length === 1 ? '' : 's'} · newest first · click the log icon
            to see deploy details
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y">
            {app.deploys.map((d) => (
              <li key={d.id} className="px-6 py-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="font-mono text-sm font-semibold text-teal-800 shrink-0">v{d.version}</span>
                    <Badge variant="outline" className="shrink-0">
                      {sourceLabel(d.source)}
                    </Badge>
                    {d.status === 'ready' ? (
                      <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 shrink-0">
                        ready
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="shrink-0">
                        failed
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground sm:text-right shrink-0 space-y-0.5">
                    <p>
                      {d.fileCount} files · {formatBytes(d.totalSize)}
                    </p>
                    <p>
                      published {formatPublishTime(d.createdAt)} · {timeAgo(d.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {d.message && (
                      <span className="text-xs text-muted-foreground/80 truncate max-w-40" title={d.message}>
                        <TriangleAlert className="inline size-3 mr-1 text-amber-500" aria-hidden />
                        notes
                      </span>
                    )}
                    {d.log && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleLog(d.id)}
                        className="h-7 px-2 text-xs"
                        aria-expanded={openLogs.has(d.id)}
                        aria-label={`Deploy log for v${d.version}`}
                      >
                        <Terminal className="size-3.5 mr-1" aria-hidden />
                        log
                        {openLogs.has(d.id) ? (
                          <ChevronDown className="size-3 ml-0.5" aria-hidden />
                        ) : (
                          <ChevronRight className="size-3 ml-0.5" aria-hidden />
                        )}
                      </Button>
                    )}
                  </div>
                </div>
                {d.log && openLogs.has(d.id) && (
                  <pre className="mt-3 rounded-lg bg-teal-950 text-teal-100 text-xs font-mono p-4 overflow-x-auto whitespace-pre-wrap">
                    {d.log}
                  </pre>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {app.githubRepo && (
        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
          <Rocket className="size-3.5" aria-hidden />
          Connected to github.com/{app.githubRepo} — every “Sync” pulls the newest files as a fresh version.
        </p>
      )}
    </motion.div>
  )
}
