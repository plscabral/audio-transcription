export type Word = { word: string; start: number; end: number }
export type Segment = { id: number; start: number; end: number; text: string; words: Word[] }

/**
 * O Parakeet devolve sub-tokens BPE — "Ask" chega como [" A", "sk"]. Um token
 * iniciado por espaço marca o começo de uma palavra nova; os demais são
 * continuação da palavra atual.
 */
export function tokensToWords(
  tokens: string[],
  timestamps: number[],
  durations: number[],
): Word[] {
  const words: Word[] = []
  let current: Word | null = null

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i]!
    const start = timestamps[i] ?? current?.end ?? 0
    // `durations` vem do decoder TDT e é o fim real do token. Quando falta,
    // usamos o início do próximo token como aproximação.
    const end = durations[i] !== undefined
      ? start + durations[i]!
      : (timestamps[i + 1] ?? start)

    const startsWord = raw.startsWith(' ') || raw.startsWith('▁')
    const text = raw.replace(/^[ ▁]+/, '')

    if (startsWord || current === null) {
      if (current) words.push(current)
      current = { word: text, start, end }
    } else {
      current.word += text
      current.end = end
    }
  }

  if (current) words.push(current)
  return words.filter((w) => w.word.length > 0)
}

/**
 * Agrupa palavras em segmentos legíveis, quebrando em pontuação final, em
 * pausas longas ou quando o segmento fica comprido demais para caber numa
 * legenda.
 */
export function wordsToSegments(
  words: Word[],
  { maxSeconds = 8, maxChars = 90, pauseSeconds = 0.7 } = {},
): Segment[] {
  const segments: Segment[] = []
  let buffer: Word[] = []

  const flush = () => {
    if (buffer.length === 0) return
    segments.push({
      id: segments.length,
      start: buffer[0]!.start,
      end: buffer[buffer.length - 1]!.end,
      text: buffer.map((w) => w.word).join(' '),
      words: buffer,
    })
    buffer = []
  }

  for (let i = 0; i < words.length; i++) {
    const word = words[i]!
    buffer.push(word)

    const next = words[i + 1]
    if (!next) break

    const spanSeconds = next.end - buffer[0]!.start
    const chars = buffer.reduce((n, w) => n + w.word.length + 1, 0)
    const gap = next.start - word.end
    const endsSentence = /[.!?…]["')\]]?$/.test(word.word)

    if (endsSentence || gap >= pauseSeconds || spanSeconds > maxSeconds || chars > maxChars) {
      flush()
    }
  }

  flush()
  return segments
}

function stamp(seconds: number, msSeparator: ',' | '.') {
  const total = Math.max(0, seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = Math.floor(total % 60)
  const ms = Math.round((total - Math.floor(total)) * 1000)
  const pad = (n: number, size = 2) => String(n).padStart(size, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}${msSeparator}${pad(ms, 3)}`
}

export function toSrt(segments: Segment[]) {
  return segments
    .map((s, i) => `${i + 1}\n${stamp(s.start, ',')} --> ${stamp(s.end, ',')}\n${s.text}\n`)
    .join('\n')
}

export function toVtt(segments: Segment[]) {
  const body = segments
    .map((s) => `${stamp(s.start, '.')} --> ${stamp(s.end, '.')}\n${s.text}\n`)
    .join('\n')
  return `WEBVTT\n\n${body}`
}
