import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { config } from './config.ts'

export type ModelFiles = {
  encoder: string
  decoder: string
  joiner: string
  tokens: string
}

/**
 * Descobre os arquivos do modelo pelo padrão de nome em vez de fixá-los.
 * Os pacotes do sherpa-onnx variam entre `encoder.onnx`, `encoder.int8.onnx`
 * e nomes com epoch/avg, e a variante quantizada convive com a fp32 no mesmo
 * diretório — preferimos a int8 quando as duas existem.
 */
export function resolveModelFiles(dir = config.modelDir): ModelFiles {
  if (!existsSync(dir)) {
    throw new Error(
      `Modelo não encontrado em ${dir}. Rode ./scripts/fetch-model.sh antes de subir a API.`,
    )
  }

  const files = readdirSync(dir)

  const pick = (role: 'encoder' | 'decoder' | 'joiner') => {
    const candidates = files.filter(
      (f) => f.endsWith('.onnx') && f.toLowerCase().includes(role),
    )
    if (candidates.length === 0) {
      throw new Error(`Arquivo do ${role} não encontrado em ${dir}`)
    }
    const int8 = candidates.find((f) => f.includes('int8'))
    return join(dir, int8 ?? candidates[0]!)
  }

  const tokens = files.find((f) => f === 'tokens.txt') ?? files.find((f) => f.includes('tokens'))
  if (!tokens) throw new Error(`tokens.txt não encontrado em ${dir}`)

  return {
    encoder: pick('encoder'),
    decoder: pick('decoder'),
    joiner: pick('joiner'),
    tokens: join(dir, tokens),
  }
}

export function recognizerConfig(files: ModelFiles) {
  return {
    featConfig: {
      sampleRate: config.sampleRate,
      featureDim: 80,
    },
    modelConfig: {
      transducer: {
        encoder: files.encoder,
        decoder: files.decoder,
        joiner: files.joiner,
      },
      tokens: files.tokens,
      numThreads: config.numThreads,
      provider: config.provider,
      debug: 0,
    },
    decodingMethod: 'greedy_search',
  }
}
