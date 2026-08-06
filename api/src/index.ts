import { Elysia, t, sse } from 'elysia'
import { cors } from '@elysiajs/cors'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { config } from './config.ts'
import { AsrPool } from './asr-pool.ts'
import { transcribe, transcribeToCompletion } from './transcribe.ts'
import { toSrt, toVtt } from './words.ts'

const poolSize = Number(Bun.env.ASR_WORKERS ?? 1)
const pool = new AsrPool(poolSize)

let modelReady = false
let modelError: string | null = null

pool
  .ready()
  .then(() => {
    modelReady = true
    console.log(`[asr] modelo carregado — ${poolSize} worker(s), ${config.numThreads} threads`)
  })
  .catch((error: Error) => {
    modelError = error.message
    console.error('[asr] falha ao carregar o modelo:', error.message)
  })

/** Grava o upload em disco: o ffmpeg precisa de um arquivo para poder fazer seek. */
async function stage(file: File) {
  const dir = await mkdtemp(join(tmpdir(), 'asr-'))
  const safeName = file.name.replace(/[^\w.\-]/g, '_') || 'audio'
  const path = join(dir, safeName)
  await writeFile(path, Buffer.from(await file.arrayBuffer()))
  return { dir, path }
}

const uploadSchema = {
  body: t.Object({
    file: t.File({ maxSize: config.maxUploadBytes }),
  }),
} as const

const app = new Elysia()
  .use(cors())
  .onError(({ error, code, set }) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return { error: 'Envie um arquivo de áudio no campo "file".' }
    }
    set.status = 500
    return { error: error instanceof Error ? error.message : String(error) }
  })

  .get('/health', ({ set }) => {
    if (modelError) {
      set.status = 503
      return { status: 'error', model: config.modelDir, error: modelError }
    }
    if (!modelReady) {
      set.status = 503
      return { status: 'loading', model: config.modelDir }
    }
    return {
      status: 'ok',
      model: config.modelDir.split('/').pop(),
      provider: config.provider,
      workers: poolSize,
      threads: config.numThreads,
    }
  })

  /** Transcrição simples: responde só quando o áudio inteiro terminou. */
  .post(
    '/transcribe',
    async ({ body, query }) => {
      const { dir, path } = await stage(body.file)
      try {
        const result = await transcribeToCompletion(path, pool)

        if (query.format === 'srt') {
          return new Response(toSrt(result.segments), {
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          })
        }
        if (query.format === 'vtt') {
          return new Response(toVtt(result.segments), {
            headers: { 'content-type': 'text/vtt; charset=utf-8' },
          })
        }
        if (query.format === 'text') {
          return new Response(result.text, {
            headers: { 'content-type': 'text/plain; charset=utf-8' },
          })
        }
        return result
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
    {
      ...uploadSchema,
      query: t.Object({
        format: t.Optional(
          t.Union([t.Literal('json'), t.Literal('text'), t.Literal('srt'), t.Literal('vtt')]),
        ),
      }),
    },
  )

  /**
   * Mesma transcrição, mas em SSE: cada fatia concluída vira um evento, então
   * a interface mostra o texto surgindo em vez de esperar em silêncio.
   */
  .post(
    '/transcribe/stream',
    async function* ({ body }) {
      const { dir, path } = await stage(body.file)
      try {
        for await (const event of transcribe(path, pool)) {
          // `sse()` já define o content-type e monta as linhas `data:` —
          // prefixá-las na mão duplica o cabeçalho de cada evento.
          yield sse({ event: event.type, data: event })
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        yield sse({ event: 'error', data: { type: 'error', message } })
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
    uploadSchema,
  )

  .listen({ port: config.port, idleTimeout: 255 })

console.log(`[api] ouvindo em http://localhost:${config.port}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await pool.shutdown()
    await app.stop()
    process.exit(0)
  })
}
