'use client'

import * as React from 'react'
import { Pause, Play } from 'lucide-react'
import { clock } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Boundary } from '@/lib/types'

type DeckProps = {
  duration: number
  currentTime: number
  playing: boolean
  boundaries: Boundary[]
  /** Índices das fatias já transcritas. */
  finished: Set<number>
  processing: boolean
  onToggle: () => void
  onSeek: (seconds: number) => void
}

/**
 * Transporte de áudio sobre a linha do tempo real. A faixa de baixo é a
 * mesma escala da de cima, dividida nas fatias que o servidor de fato
 * processa — larguras desiguais porque o corte segue o silêncio do áudio.
 */
export function Deck({
  duration,
  currentTime,
  playing,
  boundaries,
  finished,
  processing,
  onToggle,
  onSeek,
}: DeckProps) {
  const trackRef = React.useRef<HTMLDivElement>(null)
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0

  const seekFromPointer = (clientX: number) => {
    const track = trackRef.current
    if (!track || duration <= 0) return
    const rect = track.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    onSeek(ratio * duration)
  }

  // A primeira fatia ainda não concluída é a que está sendo trabalhada agora.
  const working = processing
    ? boundaries.findIndex((_, index) => !finished.has(index))
    : -1

  return (
    <div className="rounded-lg border border-line bg-surface">
      <div className="flex items-center gap-4 px-4 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label={playing ? 'Pausar' : 'Reproduzir'}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-base transition-transform hover:scale-105 active:scale-95"
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
        </button>

        <div className="flex-1">
          <div
            ref={trackRef}
            role="slider"
            tabIndex={0}
            aria-label="Posição da reprodução"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            aria-valuetext={clock(currentTime)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              seekFromPointer(e.clientX)
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) seekFromPointer(e.clientX)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTime - 5))
              if (e.key === 'ArrowRight') onSeek(Math.min(duration, currentTime + 5))
            }}
            className="group relative h-8 cursor-pointer touch-none"
          >
            <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-line" />
            <div
              className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-playhead"
              style={{ width: `${progress * 100}%` }}
            />
            <div
              className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-playhead ring-4 ring-playhead/15 transition-transform group-hover:scale-110"
              style={{ left: `${progress * 100}%` }}
            />
          </div>

          {boundaries.length > 0 && (
            <div className="mt-1 flex h-[6px] gap-px overflow-hidden rounded-sm">
              {boundaries.map((slice, index) => (
                <div
                  key={index}
                  title={`Fatia ${index + 1} · ${clock(slice.start)}–${clock(slice.start + slice.duration)}`}
                  style={{ flexGrow: slice.duration }}
                  className={cn(
                    'rounded-[1px] transition-colors duration-500',
                    finished.has(index)
                      ? 'bg-signal'
                      : index === working
                        ? 'slice-working bg-signal/60'
                        : 'bg-line',
                  )}
                />
              ))}
            </div>
          )}
        </div>

        <div className="shrink-0 font-mono text-xs tnum text-muted">
          <span className="text-ink">{clock(currentTime)}</span>
          <span className="mx-1 text-faint">/</span>
          {clock(duration)}
        </div>
      </div>
    </div>
  )
}
