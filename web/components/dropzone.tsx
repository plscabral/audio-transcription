'use client'

import * as React from 'react'
import { cn } from '@/lib/utils'

export function Dropzone({ onFile }: { onFile: (file: File) => void }) {
  const [dragging, setDragging] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onFile(file)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={cn(
        'group relative rounded-lg border border-dashed transition-colors',
        dragging ? 'border-signal bg-signal/5' : 'border-line hover:border-faint',
      )}
    >
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex w-full flex-col items-center gap-3 px-6 py-16 text-center sm:py-20"
      >
        <span className="font-display text-2xl text-ink sm:text-3xl">
          {dragging ? 'Solte o arquivo' : 'Arraste um áudio'}
        </span>
        <span className="text-sm text-muted">
          ou clique para escolher — mp3, wav, m4a, ogg, flac, opus, mp4
        </span>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept="audio/*,video/*,.m4a,.opus,.flac,.ogg,.wav,.mp3,.mp4,.webm"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />
    </div>
  )
}
