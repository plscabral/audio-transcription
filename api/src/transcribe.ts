import { probe, planChunks, decodePcm } from './audio.ts'
import { tokensToWords, wordsToSegments, type Segment, type Word } from './words.ts'
import type { AsrPool } from './asr-pool.ts'
import { config } from './config.ts'

export type TranscriptionResult = {
  text: string
  segments: Segment[]
  words: Word[]
  audio: {
    durationSeconds: number
    codec: string | null
    channels: number | null
    sampleRate: number | null
  }
  timing: {
    elapsedSeconds: number
    realTimeFactor: number
    chunks: number
  }
  model: string
}

export type ProgressEvent =
  | {
      type: 'meta'
      durationSeconds: number
      chunks: number
      /** Fronteiras reais das fatias — desiguais, porque o corte segue o silêncio. */
      boundaries: { start: number; duration: number }[]
    }
  | { type: 'chunk'; index: number; total: number; start: number; end: number; text: string }
  | { type: 'done'; result: TranscriptionResult }
  | { type: 'error'; message: string }

/**
 * Pipeline completo: sonda o arquivo, fatia, decodifica e transcreve.
 * Emite eventos conforme cada fatia fica pronta, para que a UI possa mostrar
 * o texto aparecendo em vez de uma barra de progresso indeterminada.
 */
export async function* transcribe(
  filePath: string,
  pool: AsrPool,
): AsyncGenerator<ProgressEvent> {
  const startedAt = performance.now()

  const info = await probe(filePath)
  const chunks = await planChunks(filePath, info.durationSeconds)

  yield {
    type: 'meta',
    durationSeconds: info.durationSeconds,
    chunks: chunks.length,
    boundaries: chunks.map((c) => ({ start: c.start, duration: c.duration })),
  }

  const allTokens: string[] = []
  const allTimestamps: number[] = []
  const allDurations: number[] = []

  for (const chunk of chunks) {
    const samples = await decodePcm(filePath, chunk.start, chunk.duration)

    if (samples.length === 0) continue

    const result = await pool.transcribeChunk(samples, chunk.start)

    allTokens.push(...result.tokens)
    allTimestamps.push(...result.timestamps)
    allDurations.push(...result.durations)

    yield {
      type: 'chunk',
      index: chunk.index,
      total: chunks.length,
      start: chunk.start,
      end: chunk.start + chunk.duration,
      text: result.text,
    }
  }

  const words = tokensToWords(allTokens, allTimestamps, allDurations)
  const segments = wordsToSegments(words)
  const elapsedSeconds = (performance.now() - startedAt) / 1000

  yield {
    type: 'done',
    result: {
      text: segments.map((s) => s.text).join(' ').trim(),
      segments,
      words,
      audio: {
        durationSeconds: info.durationSeconds,
        codec: info.codec,
        channels: info.channels,
        sampleRate: info.inputSampleRate,
      },
      timing: {
        elapsedSeconds: Number(elapsedSeconds.toFixed(3)),
        realTimeFactor: Number((info.durationSeconds / elapsedSeconds).toFixed(2)),
        chunks: chunks.length,
      },
      model: config.modelDir.split('/').pop() ?? 'parakeet-tdt-0.6b-v3',
    },
  }
}

/** Consome o gerador até o fim e devolve só o resultado final. */
export async function transcribeToCompletion(filePath: string, pool: AsrPool) {
  for await (const event of transcribe(filePath, pool)) {
    if (event.type === 'done') return event.result
    if (event.type === 'error') throw new Error(event.message)
  }
  throw new Error('A transcrição terminou sem produzir resultado.')
}
