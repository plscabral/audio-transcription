export const config = {
  port: Number(Bun.env.PORT ?? 3001),

  /** Diretório onde o modelo Parakeet TDT v3 (formato sherpa-onnx) está extraído. */
  modelDir:
    Bun.env.MODEL_DIR ?? '/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',

  /** Threads do ONNX Runtime. Em CPU é o principal fator de velocidade. */
  numThreads: Number(Bun.env.ASR_NUM_THREADS ?? 4),

  /** 'cpu' | 'cuda' | 'coreml'. Dentro do Docker no macOS só 'cpu' é acessível. */
  provider: Bun.env.ASR_PROVIDER ?? 'cpu',

  /** Áudios maiores que isso são fatiados antes de ir para o modelo. */
  chunkSeconds: Number(Bun.env.ASR_CHUNK_SECONDS ?? 240),

  /** Tolerância para deslocar um corte até o silêncio mais próximo. */
  chunkSlackSeconds: Number(Bun.env.ASR_CHUNK_SLACK_SECONDS ?? 30),

  maxUploadBytes: Number(Bun.env.MAX_UPLOAD_BYTES ?? 512 * 1024 * 1024),

  sampleRate: 16000,
} as const
