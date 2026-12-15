'use client'

import { useCallback, useEffect, useState } from 'react'
import { Rocket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { Dashboard } from '@/components/myhub/dashboard'
import { DeployView } from '@/components/myhub/deploy'
import { DetailView } from '@/components/myhub/detail'
import { PreviewView } from '@/components/myhub/preview'
import { fetchJson, formatPublishTime, type AppSummary } from '@/lib/client-utils'

type View =
  | { name: 'dashboard' }
  | { name: 'deploy' }
  | { name: 'detail'; appId: string }
  | { name: 'preview'; appId: string; slug: string; appName: string; version: number }

export default function Page() {
  const [view, setView] = useState<View>({ name: 'dashboard' })
  const [apps, setApps] = useState<AppSummary[]>([])
  const [loading, setLoading] = useState(true)
  const { toast } = useToast()

  const loadApps = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchJson<{ apps: AppSummary[] }>('/api/apps')
      setApps(data.apps)
    } catch (e) {
      notifyError(e instanceof Error ? e.message : 'Could not load your apps')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadApps()
  }, [loadApps])

  const notifyError = (message: string) =>
    toast({ title: 'Something went wrong', description: message, variant: 'destructive' })
  const notifyWarn = (message: string) =>
    toast({ title: 'Published — with a few notes', description: message })
  const notifyOk = (title: string, description?: string) => toast({ title, description })

  const openPreview = (app: AppSummary) =>
    setView({ name: 'preview', appId: app.id, slug: app.slug, appName: app.name, version: app.latestVersion })

  const refreshApps = () => void loadApps()

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-teal-50/50 via-background to-background">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-3">
          <button
            className="flex items-center gap-3 rounded-lg focus-visible:ring-2 focus-visible:ring-teal-600 outline-none"
            onClick={() => setView({ name: 'dashboard' })}
            aria-label="MyHub home"
          >
            <img
              src="/hub-icon-default.png?v=m1"
              alt="MyHub logo"
              className="size-9 rounded-xl object-cover shadow-sm shrink-0 ring-1 ring-black/5"
            />
            <div className="text-left">
              <p className="font-bold leading-tight">MyHub</p>
              <p className="text-[11px] text-muted-foreground leading-tight hidden sm:block">
                your personal app host
              </p>
            </div>
          </button>
          <Button
            onClick={() => setView({ name: 'deploy' })}
            className="bg-teal-700 hover:bg-teal-800 text-white"
            disabled={view.name === 'preview'}
          >
            <Rocket className="size-4 mr-1.5" aria-hidden />
            Deploy app
          </Button>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 w-full">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
          {view.name === 'dashboard' && (
            <Dashboard
              apps={apps}
              loading={loading}
              onOpenApp={openPreview}
              onOpenDetail={(app) => setView({ name: 'detail', appId: app.id })}
              onGoDeploy={() => setView({ name: 'deploy' })}
              onDeployed={refreshApps}
              onError={notifyError}
            />
          )}

          {view.name === 'deploy' && (
            <DeployView
              apps={apps}
              onDone={(appId, published) => {
                refreshApps()
                notifyOk(
                  published ? `Published v${published.version}` : 'Your app is live',
                  published
                    ? `${formatPublishTime(published.createdAt)} · ${published.fileCount} files live in MyHub now`
                    : 'It now lives inside MyHub — no other platform needed.'
                )
                if (appId) setView({ name: 'detail', appId })
              }}
              onError={notifyError}
              onWarn={notifyWarn}
            />
          )}

          {view.name === 'detail' && (
            <DetailView
              appId={view.appId}
              onBack={() => setView({ name: 'dashboard' })}
              onOpenApp={(appId) => {
                const app = apps.find((a) => a.id === appId)
                if (app) openPreview(app)
              }}
              onChanged={refreshApps}
              onPublished={(info) =>
                notifyOk(
                  `Published v${info.version}`,
                  `${formatPublishTime(info.createdAt)} · ${info.fileCount} files live now`
                )
              }
              onError={notifyError}
              onWarn={notifyWarn}
            />
          )}
        </div>
      </main>

      {/* Sticky footer */}
      <footer className="mt-auto border-t bg-background">
        <div className="mx-auto max-w-6xl px-4 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
          <p>
            <span className="font-semibold text-foreground">MyHub</span> — your apps, your rules. Upload, publish,
            update. All under one roof.
          </p>
          <p>Hosting bill: $0/month · Files stored in MyHub&apos;s own database</p>
        </div>
      </footer>

      {/* Full-screen live app view */}
      {view.name === 'preview' && (
        <PreviewView
          slug={view.slug}
          name={view.appName}
          version={view.version}
          onBack={() => setView({ name: 'dashboard' })}
        />
      )}
    </div>
  )
}
