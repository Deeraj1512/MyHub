'use client'

import { useEffect, useRef, useState } from 'react'
import { ImageUp, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { fetchJson } from '@/lib/client-utils'

interface HubPicDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** cache-buster for the preview image, bumped by the parent after every change */
  stamp: number
  /** called after the picture was saved or reset (parent refreshes header, favicon, toasts) */
  onSaved: (hasCustom: boolean) => void
  onError: (message: string) => void
}

// Dialog to set MyHub's own profile picture — the one shown in the browser tab,
// as the MyHub logo in the header, and on a phone home screen.
export function HubPicDialog({ open, onOpenChange, stamp, onSaved, onError }: HubPicDialogProps) {
  const [hasCustom, setHasCustom] = useState(false)
  const [known, setKnown] = useState(false)
  const [busy, setBusy] = useState<'upload' | 'reset' | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    setKnown(false)
    fetchJson<{ hubIcon?: { hasCustom: boolean } }>('/api/settings')
      .then((d) => {
        if (!alive) return
        setHasCustom(Boolean(d.hubIcon?.hasCustom))
        setKnown(true)
      })
      .catch(() => {
        if (alive) setKnown(true) // still allow uploading even if the check failed
      })
    return () => {
      alive = false
    }
  }, [open])

  const pickFile = () => fileRef.current?.click()

  const onFileChosen = async (file: File | undefined) => {
    if (!file) return
    if (file.type && !file.type.startsWith('image/')) {
      onError('That file is not an image — pick a PNG, JPG, WebP or GIF.')
      return
    }
    setBusy('upload')
    try {
      const fd = new FormData()
      fd.append('icon', file)
      await fetchJson('/api/settings', { method: 'POST', body: fd })
      setHasCustom(true)
      onSaved(true)
      onOpenChange(false)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save the profile picture.')
    } finally {
      setBusy(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const resetToDefault = async () => {
    setBusy('reset')
    try {
      await fetchJson('/api/settings', { method: 'DELETE' })
      setHasCustom(false)
      onSaved(false)
      onOpenChange(false)
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not reset the profile picture.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>MyHub profile picture</DialogTitle>
          <DialogDescription>
            This picture shows in the browser tab, as the MyHub logo, and when MyHub is added to a
            phone home screen.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-4 py-2">
          <img
            src={`/api/hub-icon?v=${stamp}`}
            alt="MyHub profile picture"
            className="size-28 rounded-2xl object-cover shadow-md ring-1 ring-border bg-muted"
          />
          {known && !hasCustom && (
            <p className="text-xs text-muted-foreground text-center">
              Currently using the built-in MyHub logo. Upload your own picture to make it yours.
            </p>
          )}
          {known && hasCustom && (
            <p className="text-xs text-muted-foreground text-center">
              Using your custom picture. You can replace it or go back to the default logo anytime.
            </p>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void onFileChosen(e.target.files?.[0])}
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          {hasCustom && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void resetToDefault()}
              disabled={busy !== null}
              className="sm:mr-auto"
            >
              <RotateCcw className="size-4 mr-1.5" aria-hidden />
              {busy === 'reset' ? 'Resetting…' : 'Use default logo'}
            </Button>
          )}
          <Button
            type="button"
            onClick={pickFile}
            disabled={busy !== null}
            className="bg-teal-700 hover:bg-teal-800 text-white"
          >
            <ImageUp className="size-4 mr-1.5" aria-hidden />
            {busy === 'upload' ? 'Saving…' : 'Upload picture'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
