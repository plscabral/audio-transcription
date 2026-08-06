import type { WorkerResponse } from './asr-worker.ts'

export type ChunkResult = {
  text: string
  tokens: string[]
  timestamps: number[]
  durations: number[]
}

type Job = {
  samples: Float32Array
  offsetSeconds: number
  resolve: (value: ChunkResult) => void
  reject: (error: Error) => void
}

/**
 * Pool de workers com fila FIFO. Mantido pequeno de propósito: cada worker
 * carrega uma cópia inteira do modelo na memória, então mais workers custa
 * RAM, e o ONNX Runtime já paraleliza internamente via numThreads.
 */
export class AsrPool {
  #workers: Worker[] = []
  #idle: Worker[] = []
  #queue: Job[] = []
  #pending = new Map<number, Job>()
  #nextId = 1
  #ready: Promise<void>

  constructor(size: number) {
    const boots: Promise<void>[] = []

    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL('./asr-worker.ts', import.meta.url).href)
      this.#workers.push(worker)

      boots.push(
        new Promise<void>((resolve, reject) => {
          const onBoot = (event: MessageEvent<any>) => {
            if (event.data?.type === 'ready') {
              worker.removeEventListener('message', onBoot)
              this.#idle.push(worker)
              this.#drain()
              resolve()
            } else if (event.data?.type === 'fatal') {
              worker.removeEventListener('message', onBoot)
              reject(new Error(event.data.error))
            }
          }
          worker.addEventListener('message', onBoot)
          worker.addEventListener('error', (e: any) =>
            reject(new Error(e?.message ?? 'worker falhou ao iniciar')),
          )
        }),
      )

      worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
        const data = event.data
        if (!data || typeof (data as any).id !== 'number') return

        const job = this.#pending.get(data.id)
        if (!job) return
        this.#pending.delete(data.id)

        if (data.ok) {
          job.resolve({
            text: data.text,
            tokens: data.tokens,
            timestamps: data.timestamps,
            durations: data.durations,
          })
        } else {
          job.reject(new Error(data.error))
        }

        this.#idle.push(worker)
        this.#drain()
      })
    }

    this.#ready = Promise.all(boots).then(() => undefined)
  }

  /** Resolve quando todos os workers carregaram o modelo. Rejeita se algum falhar. */
  ready() {
    return this.#ready
  }

  transcribeChunk(samples: Float32Array, offsetSeconds: number): Promise<ChunkResult> {
    return new Promise<ChunkResult>((resolve, reject) => {
      this.#queue.push({ samples, offsetSeconds, resolve, reject })
      this.#drain()
    })
  }

  #drain() {
    while (this.#queue.length > 0 && this.#idle.length > 0) {
      const worker = this.#idle.pop()!
      const job = this.#queue.shift()!
      const id = this.#nextId++
      this.#pending.set(id, job)

      // Transferimos o ArrayBuffer em vez de copiá-lo — uma fatia de 4 min a
      // 16 kHz float32 tem ~15 MB, e copiar isso por requisição pesa.
      worker.postMessage(
        { id, samples: job.samples, offsetSeconds: job.offsetSeconds },
        [job.samples.buffer],
      )
    }
  }

  async shutdown() {
    for (const worker of this.#workers) worker.terminate()
    this.#workers = []
    this.#idle = []
  }
}
