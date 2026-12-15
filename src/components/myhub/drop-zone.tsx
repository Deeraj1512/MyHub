'use client'

import { useCallback, useRef, useState } from 'react'
import { CloudUpload, FolderOpen, Loader2, FileArchive } from 'lucide-react'
import { cn } from '@/lib/utils'
import { isZipFile, type PickedFile, type UploadSelection } from '@/lib/client-utils'

interface DropZoneProps {
  onSelected: (selection: UploadSelection) => void
  disabled?: boolean
  compact?: boolean
  busy?: boolean
  title?: string
  subtitle?: string
}

// Read all entries from a directory reader (batches until empty)
function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => {
    const all: FileSystemEntry[] = []
    const step = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(all)
            return
          }
          all.push(...batch)
          step()
        },
        (err) => reject(err)
      )
    }
    step()
  })
}

// Recursively walk dropped/picked entries into a flat file list with relative paths
async function collectFromEntries(entries: FileSystemEntry[]): Promise<PickedFile[]> {
  const out: PickedFile[] = []
  const walk = async (entry: FileSystemEntry) => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject)
      )
      out.push({ file, path: entry.fullPath.replace(/^\//, '') })
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      const children = await readAllEntries(reader)
      for (const child of children) await walk(child)
    }
  }
  for (const entry of entries) await walk(entry)
  return out
}

// Netlify-style dashed drag & drop zone that accepts a whole FOLDER or a zip file
export function DropZone({ onSelected, disabled, compact, busy, title, subtitle }: DropZoneProps) {
  const [dragging, setDragging] = useState(false)
  const zipInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault()
      setDragging(false)
      if (disabled || busy) return

      // webkitGetAsEntry() must be called synchronously inside the event
      const items = Array.from(e.dataTransfer.items ?? [])
      const entries = items
        .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
        .filter((entry): entry is FileSystemEntry => entry !== null)

      if (entries.length > 0) {
        // A single dropped .zip file behaves like zip mode
        if (entries.length === 1 && entries[0].isFile && isZipName(entries[0].name)) {
          const file = await fileFromEntry(entries[0] as FileSystemFileEntry)
          if (file) onSelected({ kind: 'zip', file })
          return
        }
        const picked = await collectFromEntries(entries)
        if (picked.length > 0) {
          onSelected({ kind: 'folder', files: picked })
          return
        }
      }

      // Fallback for browsers without entry API (or plain file drags)
      const files = Array.from(e.dataTransfer.files ?? [])
      if (files.length === 1 && isZipFile(files[0])) {
        onSelected({ kind: 'zip', file: files[0] })
      } else if (files.length > 0) {
        onSelected({ kind: 'folder', files: files.map((f) => ({ file: f, path: f.name })) })
      }
    },
    [disabled, busy, onSelected]
  )

  const onZipPicked = (list: FileList | null) => {
    const file = list?.[0]
    if (file) onSelected({ kind: 'zip', file })
  }

  const onFolderPicked = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const picked: PickedFile[] = Array.from(list).map((f) => ({
      file: f,
      // webkitRelativePath looks like "my-site/assets/app.js"
      path: f.webkitRelativePath || f.name,
    }))
    onSelected({ kind: 'folder', files: picked })
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Upload an app folder or zip file"
      onClick={() => !disabled && !busy && zipInputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled && !busy) zipInputRef.current?.click()
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'flex flex-col items-center justify-center text-center border-2 border-dashed rounded-xl cursor-pointer transition-all select-none',
        compact ? 'p-6 gap-2' : 'p-10 sm:p-14 gap-3',
        dragging
          ? 'border-teal-600 bg-teal-50 scale-[1.01]'
          : 'border-teal-300 bg-teal-50/40 hover:border-teal-500 hover:bg-teal-50',
        (disabled || busy) && 'opacity-60 pointer-events-none'
      )}
    >
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          onZipPicked(e.target.files)
          e.target.value = ''
        }}
      />
      {/* webkitdirectory opens the OS folder picker — no zipping needed */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          onFolderPicked(e.target.files)
          e.target.value = ''
        }}
      />
      {busy ? (
        <Loader2 className="size-10 text-teal-600 animate-spin" aria-hidden />
      ) : (
        <CloudUpload className={cn('text-teal-600', compact ? 'size-8' : 'size-12')} aria-hidden />
      )}
      <p className={cn('font-semibold text-teal-900', compact ? 'text-sm' : 'text-base sm:text-lg')}>
        {title ?? (busy ? 'Working…' : 'Drag & drop your app folder or zip here')}
      </p>
      <p className={cn('text-teal-700/80', compact ? 'text-xs' : 'text-sm')}>
        {subtitle ?? (busy ? 'This takes a few seconds' : 'A whole folder works too — no zipping needed')}
      </p>
      {!busy && (
        <div className={cn('flex gap-2', compact ? 'mt-1' : 'mt-2')}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (!disabled) zipInputRef.current?.click()
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 transition-colors"
          >
            <FileArchive className="size-3.5" aria-hidden />
            Choose zip file
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (!disabled) folderInputRef.current?.click()
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 transition-colors"
          >
            <FolderOpen className="size-3.5" aria-hidden />
            Choose folder
          </button>
        </div>
      )}
    </div>
  )
}

function isZipName(name: string): boolean {
  return name.toLowerCase().endsWith('.zip')
}

async function fileFromEntry(entry: FileSystemFileEntry): Promise<File | null> {
  try {
    return await new Promise<File>((resolve, reject) => entry.file(resolve, reject))
  } catch {
    return null
  }
}
