'use client'

import * as React from 'react'
import { Check, Copy, Download, RotateCcw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dropzone } from '@/components/dropzone'
import { Deck } from '@/components/deck'
import { Transcript } from '@/components/transcript'
import { streamTranscription } from '@/lib/transcribe-client'
import { download, toSrt } from '@/lib/subtitles'
import { bytes, clock, seconds } from '@/lib/format'
import type { Boundary, ProgressEvent, TranscriptionResult } from '@/lib/types'

type Health = {
  status: string
  model?: string
  provider?: string
  workers?: number
  threads?: number
}

export default function Page() {
  const [health, setHealth] = React.useState<Health | null>(null)
  const [file, setFile] = React.useState<File | null>(null)
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null)

  const [running, setRunning] = React.useState(false)
  const [boundaries, setBoundaries] = React.useState<Boundary[]>([])
  const [finished, setFinished] = React.useState<Set<number>>(new Set())
  const [partial, setPartial] = React.useState('')
  const [result, setResult] = React.useState<TranscriptionResult | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const [duration, setDuration] = React.useState(0)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [playing, setPlaying] = React.useState(false)
  const [copied, setCopied] = React.useState(false)

  const audioRef = React.useRef<HTMLAudioElement>(null)
  const abortRef = React.useRef<AbortController | null>(null)

  const ready = health?.status === 'ok'

  React.useEffect(() => {
    // O modelo leva alguns segundos para carregar na subida do container;
    // consultamos até ficar pronto e então paramos.
    if (ready) return

    let cancelled = false
    const check = () =>
      fetch('/api/health')
        .then((r) => r.json())
        .then((data) => !cancelled && setHealth(data))
        .catch(() => !cancelled && setHealth({ status: 'offline' }))

    check()
    const timer = setInterval(check, 3000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [ready])

  const reset = () => {
    abortRef.current?.abort()
    if (audioUrl) URL.revokeObjectURL(audioUrl)
    setFile(null)
    setAudioUrl(null)
    setRunning(false)
    setBoundaries([])
    setFinished(new Set())
    setPartial('')
    setResult(null)
    setError(null)
    setDuration(0)
    setCurrentTime(0)
    setPlaying(false)
  }

  const start = async (incoming: File) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    if (audioUrl) URL.revokeObjectURL(audioUrl)
    const url = URL.createObjectURL(incoming)

    setFile(incoming)
    setAudioUrl(url)
    setResult(null)
    setError(null)
    setPartial('')
    setBoundaries([])
    setFinished(new Set())
    setRunning(true)

    const pieces: string[] = []

    try {
      for await (const event of streamTranscription(incoming, controller.signal)) {
        handleEvent(event, pieces)
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (!controller.signal.aborted) setRunning(false)
    }
  }

  const handleEvent = (event: ProgressEvent, pieces: string[]) => {
    switch (event.type) {
      case 'meta':
        setBoundaries(event.boundaries)
        setDuration((current) => current || event.durationSeconds)
        break
      case 'chunk':
        pieces[event.index] = event.text
        setPartial(pieces.filter(Boolean).join(' '))
        setFinished((current) => new Set(current).add(event.index))
        break
      case 'done':
        setResult(event.result)
        setPartial('')
        break
      case 'error':
        setError(event.message)
        break
    }
  }

  const seek = (value: number) => {
    const audio = audioRef.current
    if (!audio) return
    audio.currentTime = value
    setCurrentTime(value)
  }

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) void audio.play()
    else audio.pause()
  }

  const copy = async () => {
    if (!result) return
    await navigator.clipboard.writeText(result.text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  const segments = result?.segments ?? []

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line bg-base/85 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-2.5">
          <span
            title={health?.model}
            className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint"
          >
            {/* O diretório do modelo é longo demais para o cabeçalho; o nome
                completo fica no title. */}
            parakeet tdt v3
            <span className="ml-2 text-line">int8</span>
          </span>

          <span className="flex items-center gap-2 font-mono text-[11px] text-muted">
            <span
              className={
                ready
                  ? 'size-1.5 rounded-full bg-signal'
                  : 'size-1.5 rounded-full bg-faint slice-working'
              }
            />
            {ready
              ? `${health?.provider} · ${health?.threads} threads`
              : health?.status === 'loading'
                ? 'carregando modelo'
                : 'API fora do ar'}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-24">
        <section className="py-14 sm:py-20">
          <h1 className="font-display text-[2.75rem] leading-[1.05] tracking-[-0.01em] sm:text-6xl">
            Transcrição local
          </h1>
          <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-muted">
            25 idiomas, timestamps por palavra, nenhum byte saindo da máquina. O áudio é
            fatiado nos silêncios e cada fatia volta assim que fica pronta.
          </p>
        </section>

        {!file && <Dropzone onFile={start} />}

        {file && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="truncate font-mono text-sm text-ink">{file.name}</h2>
              <span className="font-mono text-xs text-faint">{bytes(file.size)}</span>
            </div>

            {audioUrl && (
              <audio
                ref={audioRef}
                src={audioUrl}
                preload="metadata"
                onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                className="hidden"
              />
            )}

            <Deck
              duration={duration}
              currentTime={currentTime}
              playing={playing}
              boundaries={boundaries}
              finished={finished}
              processing={running}
              onToggle={toggle}
              onSeek={seek}
            />

            {error && (
              <div className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" />
                <div className="text-sm">
                  <p className="text-ink">A transcrição parou.</p>
                  <p className="mt-0.5 text-muted">{error}</p>
                </div>
              </div>
            )}

            {result && (
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
                <Metric label="áudio" value={clock(result.audio.durationSeconds)} />
                <Metric label="processamento" value={seconds(result.timing.elapsedSeconds)} />
                <Metric
                  label="velocidade"
                  value={`${result.timing.realTimeFactor}×`}
                  accent
                />
                <Metric label="trechos" value={String(result.segments.length)} />
              </dl>
            )}

            {(segments.length > 0 || partial) && (
              <div className="pt-1">
                <Transcript
                  segments={segments}
                  currentTime={currentTime}
                  onSeek={seek}
                  partial={partial}
                />
              </div>
            )}

            {running && !partial && (
              <p className="py-8 text-center font-mono text-xs text-faint">
                lendo o áudio…
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              {result && (
                <>
                  <Button variant="outline" size="sm" onClick={copy}>
                    {copied ? <Check /> : <Copy />}
                    {copied ? 'Copiado' : 'Copiar texto'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      download(
                        `${file.name.replace(/\.[^.]+$/, '')}.srt`,
                        toSrt(result.segments),
                      )
                    }
                  >
                    <Download />
                    Baixar .srt
                  </Button>
                </>
              )}
              <Button variant="ghost" size="sm" onClick={reset}>
                <RotateCcw />
                Outro arquivo
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string
  value: string
  accent?: boolean
}) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
        {label}
      </dt>
      <dd
        className={`mt-1 font-mono text-lg tnum ${accent ? 'text-signal' : 'text-ink'}`}
      >
        {value}
      </dd>
    </div>
  )
}
