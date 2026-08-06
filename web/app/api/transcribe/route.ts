const API_URL = process.env.API_URL ?? 'http://api:3001'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 3600

/**
 * Proxy para a API de transcrição. Existe por dois motivos: o navegador não
 * precisa saber o endereço interno do serviço (nada de CORS nem de variável
 * de ambiente exposta ao cliente), e o corpo do upload é repassado em
 * streaming, sem carregar o arquivo inteiro na memória do Next.
 */
export async function POST(request: Request) {
  const upstream = `${API_URL}/transcribe/stream`

  try {
    const response = await fetch(upstream, {
      method: 'POST',
      headers: {
        'content-type': request.headers.get('content-type') ?? 'application/octet-stream',
      },
      body: request.body,
      // Necessário para enviar um corpo em streaming no fetch do Node.
      duplex: 'half',
      signal: request.signal,
    } as RequestInit & { duplex: 'half' })

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      return new Response(detail || `A API respondeu ${response.status}.`, {
        status: response.status,
      })
    }

    return new Response(response.body, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return new Response(`Não foi possível falar com a API de transcrição: ${message}`, {
      status: 502,
    })
  }
}
