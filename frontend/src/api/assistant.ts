// Client for the assistant service (spec 001, RF-03).

export interface Intent {
  intencion: string
  parametros: Record<string, string | number>
  confianza: number
}

const ASSISTANT_URL = import.meta.env.VITE_ASSISTANT_URL ?? 'http://localhost:8001'
const TIMEOUT_MS = 5000

export class BackendUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('Assistant service unavailable', { cause })
    this.name = 'BackendUnavailableError'
  }
}

export async function interpret(texto: string): Promise<Intent> {
  let response: Response
  try {
    response = await fetch(`${ASSISTANT_URL}/interpret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto: texto.slice(0, 500) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    throw new BackendUnavailableError(error)
  }
  if (!response.ok) {
    throw new BackendUnavailableError(`HTTP ${response.status}`)
  }
  return (await response.json()) as Intent
}
