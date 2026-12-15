'use client'

import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Box,
  Camera,
  ExternalLink,
  GitBranch,
  History,
  ImageOff,
  Layers,
  MoreVertical,
  Package,
  RefreshCw,
  Rocket,
  Trash2,
  Upload,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { DropZone } from './drop-zone'
import { AppAvatar } from './app-avatar'
import {
  buildUploadFormData,
  fetchJson,
  formatBytes,
  formatPublishTime,
  isZipFile,
  timeAgo,
  uploadWithProgress,
  type AppSummary,
  type DeployResult,
  type UploadSelection,
} from '@/lib/client-utils'

interface DashboardProps {
  apps: AppSummary[]
  loading: boolean
  onOpenApp: (app: AppSummary) => void
  onOpenDetail: (app: AppSummary) => void
  onGoDeploy: () => void
  onDeployed: () => void
  onError: (message: string) => void
}

export function Dashboard({ apps, loading, onOpenApp, onOpenDetail, onGoDeploy, onDeployed, onError }: DashboardProps) {
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)

  const totalVersions = apps.reduce((s, a) => s + a.deployCount, 0)
  const totalSize = apps.reduce((s, a) => s + a.latestSize, 0)

  const quickUpload = async (selection: UploadSelection) => {
    if (selection.kind === 'zip' && !isZipFile(selection.file)) {
      onError('Please choose a .zip file or a folder.')
      return
    }
    setUploading(true)
    setProgress(0)
    try {
      const fd = buildUploadFormData(selection)
      const result = await uploadWithProgress<DeployResult>('/api/apps', fd, setProgress)
      onDeployed()
      onOpenDetail(emptyAppShape(result))
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Hero with stats */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-2xl bg-gradient-to-br from-teal-950 via-teal-900 to-teal-800 text-white p-6 sm:p-8 shadow-lg"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-10">
          <div className="flex-1 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Your apps. One roof. <span className="text-teal-300">$0/month.</span>
            </h2>
            <p className="text-teal-100/80 text-sm sm:text-base max-w-xl">
              Upload a zip or sync a GitHub repo — MyHub stores it and keeps it live. No other platform needed,
              no surprise bills.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button onClick={onGoDeploy} className="bg-teal-400 text-teal-950 hover:bg-teal-300 font-semibold">
                <Rocket className="size-4 mr-1.5" aria-hidden />
                Deploy an app
              </Button>
            </div>
          </div>
          <dl className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3 flex-1 max-w-none lg:max-w-2xl">
            <StatTile icon={<Package className="size-4" />} label="Apps hosted" value={loading ? '…' : String(apps.length)} />
            <StatTile icon={<History className="size-4" />} label="Total versions" value={loading ? '…' : String(totalVersions)} />
            <StatTile icon={<Layers className="size-4" />} label="Storage used" value={loading ? '…' : formatBytes(totalSize)} />
            <StatTile icon={<Box className="size-4" />} label="Hosting bill" value="$0" highlight />
          </dl>
        </div>
        {uploading && (
          <div className="mt-5">
            <div className="flex justify-between text-xs text-teal-200 mb-1">
              <span>Uploading & publishing…</span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-teal-950/60 overflow-hidden">
              <div className="h-full bg-teal-400 transition-all" style={{ width: `${progress}%` }} />
            </div>
          </div>
        )}
      </motion.section>

      {/* Quick deploy drop zone */}
      <section aria-label="Quick deploy">
        <DropZone onSelected={quickUpload} busy={uploading} disabled={loading} />
      </section>

      {/* Apps grid */}
      <section aria-label="Your hosted apps" className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Hosted apps</h3>
          <span className="text-sm text-muted-foreground">{loading ? 'loading…' : `${apps.length} app${apps.length === 1 ? '' : 's'}`}</span>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-40 rounded-xl" />
            ))}
          </div>
        ) : apps.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center space-y-3">
              <Package className="size-10 mx-auto text-teal-600" aria-hidden />
              <p className="font-medium">No apps yet — your hub is waiting.</p>
              <p className="text-sm text-muted-foreground">
                Drop a folder or zip above, or connect a GitHub repo to publish your first app.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {apps.map((app, i) => (
              <AppCard
                key={app.id}
                app={app}
                index={i}
                onOpenApp={onOpenApp}
                onOpenDetail={onOpenDetail}
                onDeleted={onDeployed}
                onChanged={onDeployed}
                onError={onError}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function emptyAppShape(result: DeployResult): AppSummary {
  const now = new Date().toISOString()
  return {
    id: result.app?.id ?? '',
    name: result.app?.name ?? 'My app',
    slug: result.app?.slug ?? 'app',
    description: null,
    githubRepo: null,
    hasIcon: false,
    createdAt: now,
    updatedAt: now,
    latestVersion: result.deploy.version,
    latestStatus: 'ready',
    latestSource: 'upload',
    lastDeployAt: result.deploy.createdAt,
    latestSize: result.deploy.totalSize,
    deployCount: 1,
  }
}

function StatTile({ icon, label, value, highlight }: { icon: React.ReactNode; label: string; value: string; highlight?: boolean }) {
  return (
    <div className="rounded-xl bg-white/10 border border-white/10 px-4 py-3">
      <dt className="flex items-center gap-1.5 text-xs text-teal-100/70">
        {icon}
        {label}
      </dt>
      <dd className={`text-xl font-bold mt-1 ${highlight ? 'text-teal-300' : ''}`}>{value}</dd>
    </div>
  )
}

interface AppCardProps {
  app: AppSummary
  index: number
  onOpenApp: (app: AppSummary) => void
  onOpenDetail: (app: AppSummary) => void
  onDeleted: () => void
  onChanged: () => void
  onError: (message: string) => void
}

function AppCard({ app, index, onOpenApp, onOpenDetail, onDeleted, onChanged, onError }: AppCardProps) {
  const [deleting, setDeleting] = useState(false)
  const [picBust, setPicBust] = useState(0)
  const iconInputRef = useRef<HTMLInputElement>(null)

  const uploadIcon = async (file: File) => {
    const fd = new FormData()
    fd.append('icon', file)
    try {
      await fetchJson(`/api/apps/${app.id}/icon`, { method: 'PUT', body: fd })
      setPicBust((b) => b + 1)
      onChanged()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not set the profile pic')
    }
  }

  const removeIcon = async () => {
    try {
      await fetchJson(`/api/apps/${app.id}/icon`, { method: 'DELETE' })
      setPicBust((b) => b + 1)
      onChanged()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not remove the profile pic')
    }
  }

  const remove = async () => {
    setDeleting(true)
    try {
      const res = await fetch(`/api/apps/${app.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Could not delete this app.')
      onDeleted()
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Delete failed')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.05, 0.3) }}
    >
      <Card className="h-full hover:shadow-md transition-shadow border-teal-100">
        <CardContent className="p-5 flex flex-col gap-3 h-full">
          <div className="flex items-start justify-between gap-2">
            <button
              className="flex items-center gap-3 min-w-0 text-left group"
              onClick={() => onOpenDetail(app)}
              aria-label={`Open details of ${app.name}`}
            >
              <AppAvatar
                appId={app.id}
                name={app.name}
                hasIcon={app.hasIcon}
                bust={picBust}
                className="size-10 rounded-xl"
                textClassName="text-base"
              />
              <span className="font-semibold text-base leading-tight group-hover:text-teal-700 transition-colors truncate">
                {app.name}
              </span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Menu for ${app.name}`}>
                  {deleting ? <RefreshCw className="size-4 animate-spin" /> : <MoreVertical className="size-4" />}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => iconInputRef.current?.click()}>
                  <Camera className="size-4 mr-2" /> {app.hasIcon ? 'Change profile pic' : 'Set profile pic'}
                </DropdownMenuItem>
                {app.hasIcon && (
                  <DropdownMenuItem onClick={removeIcon}>
                    <ImageOff className="size-4 mr-2" /> Remove profile pic
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => onOpenDetail(app)}>
                  <History className="size-4 mr-2" /> Versions & details
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={remove} className="text-red-600 focus:text-red-600">
                  <Trash2 className="size-4 mr-2" /> Delete app
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* hidden picker for the profile pic */}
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

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-100">
              <span className="size-1.5 rounded-full bg-emerald-500 mr-1" aria-hidden />
              Live
            </Badge>
            <Badge variant="outline">v{app.latestVersion}</Badge>
            {app.githubRepo && (
              <Badge variant="outline" className="text-teal-700 border-teal-300">
                <GitBranch className="size-3 mr-1" aria-hidden />
                GitHub
              </Badge>
            )}
          </div>

          <div className="text-xs text-muted-foreground space-y-0.5 flex-1">
            <p>/{app.slug} · {formatBytes(app.latestSize)}</p>
            <p>
              v{app.latestVersion} · {timeAgo(app.lastDeployAt)}
              {app.lastDeployAt && ` · ${formatPublishTime(app.lastDeployAt)}`}
            </p>
          </div>

          <div className="flex gap-2">
            <Button size="sm" onClick={() => onOpenApp(app)} className="flex-1 bg-teal-700 hover:bg-teal-800 text-white">
              <ExternalLink className="size-3.5 mr-1.5" aria-hidden />
              Open
            </Button>
            <Button size="sm" variant="outline" onClick={() => onOpenDetail(app)} className="flex-1">
              <Upload className="size-3.5 mr-1.5" aria-hidden />
              Manage
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
