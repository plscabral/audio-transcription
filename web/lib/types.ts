export type Word = { word: string; start: number; end: number }

export type Segment = {
  id: number
  start: number
  end: number
  text: string
  words: Word[]
}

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

export type Boundary = { start: number; duration: number }

export type ProgressEvent =
  | { type: 'meta'; durationSeconds: number; chunks: number; boundaries: Boundary[] }
  | {
      type: 'chunk'
      index: number
      total: number
      start: number
      end: number
      text: string
    }
  | { type: 'done'; result: TranscriptionResult }
  | { type: 'error'; message: string }
