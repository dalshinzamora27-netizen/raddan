// Client for the assistant service, through the gateway (spec 001, RF-03).

import { apiFetch, BackendUnavailableError, jsonBody } from './http'

export { BackendUnavailableError } from './http'

export interface Intent {
  intencion: string
  parametros: Record<string, string | number>
  confianza: number
}

export async function interpret(texto: string): Promise<Intent> {
  const response = await apiFetch('/api/assistant/interpret', {
    method: 'POST',
    ...jsonBody({ texto: texto.slice(0, 500) }),
  })
  if (!response.ok) throw new BackendUnavailableError(`HTTP ${response.status}`)
  return (await response.json()) as Intent
}
