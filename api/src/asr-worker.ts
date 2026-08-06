/**
 * Worker de reconhecimento. O binding nativo do sherpa-onnx é síncrono e
 * bloqueante — decodificar no thread principal congelaria toda a API durante
 * a transcrição. Cada worker carrega sua própria instância do recognizer e
 * consome fatias de áudio uma a uma.
 */
import { createRequire } from 'node:module'
import { resolveModelFiles, recognizerConfig } from './model.ts'
import { config } from './config.ts'

// O addon é CommonJS nativo; `require` evita o interop de ESM do Bun.
const require = createRequire(import.meta.url)
const sherpa = require('sherpa-onnx-node')

export type WorkerRequest = {
  id: number
  samples: Float32Array
  offsetSeconds: number
}

export type WorkerResponse =
  | {
      id: number
      ok: true
      text: string
      tokens: string[]
      timestamps: number[]
      durations: number[]
    }
  | { id: number; ok: false; error: string }

let recognizer: any

try {
  recognizer = new sherpa.OfflineRecognizer(recognizerConfig(resolveModelFiles()))
  postMessage({ type: 'ready' })
} catch (error) {
  postMessage({
    type: 'fatal',
    error: error instanceof Error ? error.message : String(error),
  })
}

declare const self: Worker

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, samples, offsetSeconds } = event.data

  try {
    const stream = recognizer.createStream()
    stream.acceptWaveform({ sampleRate: config.sampleRate, samples })
    recognizer.decode(stream)
    const result = recognizer.getResult(stream)

    // Os timestamps vêm relativos ao início da fatia; realinhamos ao áudio
    // completo aqui para que o chamador não precise saber do fatiamento.
    const timestamps: number[] = (result.timestamps ?? []).map(
      (t: number) => t + offsetSeconds,
    )

    const response: WorkerResponse = {
      id,
      ok: true,
      text: (result.text ?? '').trim(),
      tokens: result.tokens ?? [],
      timestamps,
      durations: result.durations ?? [],
    }
    postMessage(response)
  } catch (error) {
    const response: WorkerResponse = {
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }
    postMessage(response)
  }
}
