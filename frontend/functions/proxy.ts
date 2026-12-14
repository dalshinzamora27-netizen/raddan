// Spec 009, RF-37 and RNF-41: forwards /api/* from Cloudflare Pages to the backend tunnel.
// Kept free of Cloudflare types so Vitest can test it as plain fetch code.

/** Header that tells the frontend the tunnel itself is down (not a 5xx from the backend). */
export const TUNNEL_DOWN_HEADER = 'X-Raddan-Tunnel'
/** Shorter than the frontend's 8 s, so the user hears "no puedo conectarme" instead of a silent abort. */
export const TIMEOUT_MS = 7000

type Fetch = (input: Request | string | URL, init?: RequestInit) => Promise<Response>

function tunnelDown(): Response {
  return new Response(JSON.stringify({ detail: 'Backend no disponible' }), {
    status: 502,
    headers: { 'Content-Type': 'application/json', [TUNNEL_DOWN_HEADER]: 'down' },
  })
}

export async function forward(
  request: Request,
  backendUrl: string | undefined,
  send: Fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): Promise<Response> {
  const incoming = new URL(request.url)
  let target: URL
  try {
    // Trimmed: a secret set from a Windows pipe can carry a newline or a BOM.
    target = new URL(incoming.pathname + incoming.search, (backendUrl ?? '').replace(/^\uFEFF/, '').trim())
  } catch {
    return tunnelDown()
  }
  const headers = new Headers(request.headers)
  headers.delete('host')
  const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
  try {
    return await send(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    return tunnelDown()
  }
}
