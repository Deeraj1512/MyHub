'use client'

import { motion } from 'framer-motion'
import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

interface PreviewViewProps {
  slug: string
  name: string
  version: number
  onBack: () => void
}

// Full-screen live view of a hosted app, running inside MyHub
export function PreviewView({ slug, name, version, onBack }: PreviewViewProps) {
  const src = `/api/serve/${slug}/`

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-50 flex flex-col bg-white"
    >
      <header className="flex items-center gap-3 px-3 sm:px-4 h-14 border-b bg-white shrink-0">
        <Button variant="ghost" size="sm" onClick={onBack} className="shrink-0">
          <ArrowLeft className="size-4 mr-1.5" aria-hidden />
          MyHub
        </Button>
        <div className="min-w-0 flex-1 flex items-center gap-2">
          <span className="font-semibold truncate">{name}</span>
          <Badge variant="outline" className="shrink-0 hidden sm:inline-flex">
            v{version}
          </Badge>
          <Badge className="bg-emerald-100 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 shrink-0 hidden md:inline-flex">
            <ShieldCheck className="size-3 mr-1" aria-hidden />
            hosted by MyHub
          </Badge>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(src, '_blank', 'noopener')}
          className="shrink-0"
        >
          <ExternalLink className="size-4 mr-1.5" aria-hidden />
          <span className="hidden sm:inline">Open in new tab</span>
          <span className="sm:hidden">Open</span>
        </Button>
      </header>
      <iframe
        key={version}
        src={src}
        title={`${name} — live app`}
        className="flex-1 w-full border-0 bg-white"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads"
      />
    </motion.div>
  )
}
