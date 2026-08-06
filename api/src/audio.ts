import { config } from './config.ts'

export type AudioInfo = {
  durationSeconds: number
  codec: string | null
  channels: number | null
  inputSampleRate: number | null
}

/**
 * Lê metadados do arquivo sem decodificar o áudio inteiro.
 */
export async function probe(filePath: string): Promise<AudioInfo> {
  const proc = Bun.spawn(
    [
      'ffprobe',
      '-v', 'error',
      '-select_streams', 'a:0',
      '-show_entries', 'format=duration:stream=codec_name,channels,sample_rate',
      '-of', 'json',
      filePath,
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  )

  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])

  if (code !== 0) {
    throw new Error(`Não foi possível ler o arquivo de áudio: ${err.trim()}`)
  }

  const data = JSON.parse(out) as {
    format?: { duration?: string }
    streams?: { codec_name?: string; channels?: number; sample_rate?: string }[]
  }

  const stream = data.streams?.[0]
  if (!stream) throw new Error('O arquivo não contém nenhuma faixa de áudio.')

  const duration = Number(data.format?.duration ?? 0)
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Não foi possível determinar a duração do áudio.')
  }

  return {
    durationSeconds: duration,
    codec: stream.codec_name ?? null,
    channels: stream.channels ?? null,
    inputSampleRate: stream.sample_rate ? Number(stream.sample_rate) : null,
  }
}

/**
 * Decodifica um trecho para PCM float32 mono a 16 kHz — o formato que o
 * Parakeet espera. Qualquer container/codec que o ffmpeg abra serve de entrada.
 */
export async function decodePcm(
  filePath: string,
  startSeconds?: number,
  durationSeconds?: number,
): Promise<Float32Array> {
  const args = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin']

  // -ss antes de -i faz o seek no container, que é ordens de magnitude
  // mais rápido do que decodificar tudo e descartar.
  if (startSeconds !== undefined) args.push('-ss', startSeconds.toFixed(3))
  args.push('-i', filePath)
  if (durationSeconds !== undefined) args.push('-t', durationSeconds.toFixed(3))

  args.push(
    '-vn',
    '-map', 'a:0',
    '-ac', '1',
    '-ar', String(config.sampleRate),
    '-f', 'f32le',
    '-acodec', 'pcm_f32le',
    'pipe:1',
  )

  const proc = Bun.spawn(args, { stdout: 'pipe', stderr: 'pipe' })
  const [buffer, err, code] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])

  if (code !== 0) throw new Error(`Falha ao decodificar o áudio: ${err.trim()}`)

  // O buffer do ffmpeg pode não estar alinhado em 4 bytes no final se o
  // processo for interrompido; truncamos para um múltiplo exato de float32.
  const usable = buffer.byteLength - (buffer.byteLength % 4)
  return new Float32Array(buffer, 0, usable / 4)
}

export type Chunk = { index: number; start: number; duration: number }

/**
 * Divide o áudio em fatias processáveis. Em vez de cortar em intervalos fixos
 * (o que parte palavras ao meio), procura o silêncio mais próximo do alvo e
 * corta ali. Cai para o corte fixo quando não encontra silêncio na janela.
 */
export async function planChunks(
  filePath: string,
  totalDuration: number,
): Promise<Chunk[]> {
  const target = config.chunkSeconds
  if (totalDuration <= target) {
    return [{ index: 0, start: 0, duration: totalDuration }]
  }

  const silences = await detectSilences(filePath)
  const chunks: Chunk[] = []
  let cursor = 0

  while (cursor < totalDuration - 0.05) {
    const ideal = cursor + target
    if (ideal >= totalDuration) {
      chunks.push({
        index: chunks.length,
        start: cursor,
        duration: totalDuration - cursor,
      })
      break
    }

    const cut = nearestSilence(silences, ideal, config.chunkSlackSeconds, cursor)
    chunks.push({ index: chunks.length, start: cursor, duration: cut - cursor })
    cursor = cut
  }

  return chunks
}

type Silence = { start: number; end: number }

async function detectSilences(filePath: string): Promise<Silence[]> {
  const proc = Bun.spawn(
    [
      'ffmpeg', '-hide_banner', '-nostdin',
      '-i', filePath,
      '-af', 'silencedetect=noise=-32dB:d=0.35',
      '-f', 'null', '-',
    ],
    { stdout: 'ignore', stderr: 'pipe' },
  )

  const [stderr, code] = await Promise.all([
    new Response(proc.stderr).text(),
    proc.exited,
  ])

  // silencedetect é um recurso de qualidade, não de correção: se falhar,
  // seguimos com corte em intervalo fixo.
  if (code !== 0) return []

  const silences: Silence[] = []
  let pendingStart: number | null = null

  for (const line of stderr.split('\n')) {
    const start = line.match(/silence_start:\s*(-?[\d.]+)/)
    if (start) {
      pendingStart = Number(start[1])
      continue
    }
    const end = line.match(/silence_end:\s*(-?[\d.]+)/)
    if (end && pendingStart !== null) {
      silences.push({ start: pendingStart, end: Number(end[1]) })
      pendingStart = null
    }
  }

  return silences
}

function nearestSilence(
  silences: Silence[],
  ideal: number,
  slack: number,
  floor: number,
): number {
  let best: number | null = null
  let bestDistance = Infinity

  for (const s of silences) {
    // O meio do silêncio é o ponto mais seguro para cortar.
    const mid = (s.start + s.end) / 2
    if (mid <= floor + 1) continue
    const distance = Math.abs(mid - ideal)
    if (distance <= slack && distance < bestDistance) {
      best = mid
      bestDistance = distance
    }
  }

  return best ?? ideal
}
