// Client for the users service, through the gateway (spec 004).

import {
  API_URL,
  apiFetch,
  clearSession,
  jsonBody,
  loadSession,
  readJson,
  saveTokens,
  type Session,
} from './http'

export interface Preferences {
  velocidad_voz: number
  volumen_defecto: number
  alto_contraste: boolean
  tamano_texto: number
}

export const DEFAULT_PREFERENCES: Preferences = {
  velocidad_voz: 1,
  volumen_defecto: 60,
  alto_contraste: false,
  tamano_texto: 20,
}

export type FavoriteType = 'video' | 'pagina' | 'contacto'

export interface Favorite {
  id: string
  tipo: FavoriteType
  referencia: string
  titulo: string
  creado_en: string
}

export interface CommandEntry {
  texto_reconocido: string
  intencion: string
  exito: boolean
  duracion_ms: number
  creado_en?: string
}

export interface Metrics {
  desde: string
  hasta: string
  total_comandos: number
  tasa_exito: number
  mediana_duracion_ms: number | null
  intenciones_frecuentes: { intencion: string; total: number }[]
}

type Tokens = Parameters<typeof saveTokens>[0]

export async function register(nombre: string, email: string, password: string): Promise<Session> {
  const response = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    ...jsonBody({ nombre, email, password }),
  })
  return saveTokens(await readJson<Tokens>(response))
}

export async function login(email: string, password: string): Promise<Session> {
  const response = await fetch(`${API_URL}/api/auth/login`, { method: 'POST', ...jsonBody({ email, password }) })
  return saveTokens(await readJson<Tokens>(response))
}

export async function logout(): Promise<void> {
  const session = loadSession()
  if (session) {
    // Best effort: even if the server does not answer, the session is closed on this device.
    await fetch(`${API_URL}/api/auth/logout`, {
      method: 'POST',
      ...jsonBody({ refresh_token: session.refresh_token }),
    }).catch(() => undefined)
  }
  clearSession('logout')
}

export async function getPreferences(): Promise<Preferences> {
  return readJson<Preferences>(await apiFetch('/api/users/me/preferences'))
}

export async function savePreferences(preferences: Preferences): Promise<Preferences> {
  return readJson<Preferences>(
    await apiFetch('/api/users/me/preferences', { method: 'PUT', ...jsonBody(preferences) }),
  )
}

export async function listFavorites(): Promise<Favorite[]> {
  return readJson<Favorite[]>(await apiFetch('/api/users/me/favorites'))
}

export async function addFavorite(favorite: Pick<Favorite, 'tipo' | 'referencia' | 'titulo'>): Promise<Favorite> {
  return readJson<Favorite>(await apiFetch('/api/users/me/favorites', { method: 'POST', ...jsonBody(favorite) }))
}

export async function deleteFavorite(id: string): Promise<void> {
  const response = await apiFetch(`/api/users/me/favorites/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!response.ok && response.status !== 404) await readJson(response)
}

export async function recentCommands(limit = 5): Promise<CommandEntry[]> {
  return readJson<CommandEntry[]>(await apiFetch(`/api/users/me/commands?limit=${limit}`))
}

export async function deleteHistory(): Promise<void> {
  const response = await apiFetch('/api/users/me/commands', { method: 'DELETE' })
  if (!response.ok) await readJson(response)
}

/** RF-20: fire and forget, a failed log must never disturb the user. */
export function logCommand(command: CommandEntry): void {
  void apiFetch('/api/users/me/commands', { method: 'POST', ...jsonBody(command) }).catch(() => undefined)
}

function rangeQuery(days: number): string {
  const hasta = new Date()
  const desde = new Date(hasta.getTime() - days * 24 * 3600 * 1000)
  return `desde=${encodeURIComponent(desde.toISOString())}&hasta=${encodeURIComponent(hasta.toISOString())}`
}

export async function getMetrics(days: number): Promise<Metrics> {
  return readJson<Metrics>(await apiFetch(`/api/users/me/metrics?${rangeQuery(days)}`))
}

export async function downloadMetricsCsv(days: number): Promise<Blob> {
  const response = await apiFetch(`/api/users/me/metrics.csv?${rangeQuery(days)}`)
  if (!response.ok) await readJson(response)
  return response.blob()
}
