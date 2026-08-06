import type { ProgressEvent } from './types'

/**
 * Consome o SSE da API. `EventSource` não serve aqui porque só faz GET e a
 * transcrição precisa enviar o arquivo no corpo — então lemos o stream do
 * fetch e separamos os eventos na mão.
 */
export async function* streamTranscription(
  file: File,
  signal: AbortSignal,
): AsyncGenerator<ProgressEvent> {
  const form = new FormData()
  form.append('file', file)

  const response = await fetch('/api/transcribe', {
    method: 'POST',
    body: form,
    signal,
  })

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '')
    throw new Error(
      detail || `A API respondeu ${response.status}. Verifique se o serviço está no ar.`,
    )
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })

    // Eventos SSE são separados por linha em branco; um evento pode chegar
    // partido entre dois chunks da rede, então só processamos os completos.
    let separator = buffer.indexOf('\n\n')
    while (separator !== -1) {
      const raw = buffer.slice(0, separator)
      buffer = buffer.slice(separator + 2)

      const data = raw
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('')

      if (data) {
        try {
          yield JSON.parse(data) as ProgressEvent
        } catch {
          // Evento malformado não deve derrubar a transcrição inteira.
        }
      }

      separator = buffer.indexOf('\n\n')
    }
  }
}
