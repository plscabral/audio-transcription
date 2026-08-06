const API_URL = process.env.API_URL ?? 'http://api:3001'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const response = await fetch(`${API_URL}/health`, { cache: 'no-store' })
    return new Response(await response.text(), {
      status: response.status,
      headers: { 'content-type': 'application/json' },
    })
  } catch {
    return Response.json({ status: 'offline' }, { status: 503 })
  }
}
