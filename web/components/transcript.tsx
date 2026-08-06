'use client'

import * as React from 'react'
import { clock } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Segment } from '@/lib/types'

type TranscriptProps = {
  segments: Segment[]
  currentTime: number
  onSeek: (seconds: number) => void
  /** Texto parcial das fatias já processadas, enquanto a transcrição corre. */
  partial?: string
}

export function Transcript({ segments, currentTime, onSeek, partial }: TranscriptProps) {
  const activeIndex = React.useMemo(() => {
    // Percorre de trás para frente: o último segmento iniciado é o corrente.
    for (let i = segments.length - 1; i >= 0; i--) {
      if (currentTime >= segments[i]!.start) return i
    }
    return -1
  }, [segments, currentTime])

  if (segments.length === 0 && partial) {
    return (
      <p className="max-w-[68ch] text-[17px] leading-[1.75] text-muted">
        {partial}
        <span className="ml-1 inline-block h-[1.1em] w-[2px] translate-y-[3px] bg-signal slice-working" />
      </p>
    )
  }

  return (
    <ol className="divide-y divide-line">
      {segments.map((segment, index) => {
        const active = index === activeIndex

        return (
          <li key={segment.id}>
            <button
              type="button"
              onClick={() => onSeek(segment.start)}
              className={cn(
                'group grid w-full grid-cols-[3.5rem_1fr] gap-4 py-3 text-left transition-colors sm:grid-cols-[4.5rem_1fr] sm:gap-6',
                active ? 'bg-playhead/[0.06]' : 'hover:bg-raised/60',
              )}
            >
              <span
                className={cn(
                  'pl-1 pt-[5px] font-mono text-xs tnum transition-colors sm:pl-3',
                  active ? 'text-playhead' : 'text-faint group-hover:text-muted',
                )}
              >
                {clock(segment.start)}
              </span>

              <span className="pr-1 text-[17px] leading-[1.7] sm:pr-3">
                {segment.words.map((word, wordIndex) => {
                  const spoken = currentTime >= word.start && currentTime < word.end
                  return (
                    <span
                      key={wordIndex}
                      className={cn(
                        'transition-colors duration-150',
                        spoken
                          ? 'text-playhead'
                          : active
                            ? 'text-ink'
                            : 'text-ink/70 group-hover:text-ink',
                      )}
                    >
                      {word.word}{' '}
                    </span>
                  )
                })}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
