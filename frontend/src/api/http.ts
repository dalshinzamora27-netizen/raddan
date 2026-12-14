// HTTP layer: every call goes through the API Gateway, with the session token renewed on its own (spec 004).

// Production builds leave it empty (frontend/.env.production): same origin, through the Pages proxy (spec 009).
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
/** Set by the Pages proxy when the backend tunnel is down (functions/proxy.ts). */
export const TUNNEL_DOWN_HEADER = 'X-Raddan-Tunnel'
const TIMEOUT_MS = 8000
const RENEW_MARGIN_MS = 30_000
const SESSION_KEY = 'raddan.session'

export interface SessionUser {
  id: string
  email: string
  nombre: string
}

export interface Session {
  access_token: string
  refresh_token: string
  expires_at: number
  usuario: SessionUser
}

interface TokenResponse {
  access_token: string
  refresh_token: string
  expires_in: number
  usuario: SessionUser
}

export class BackendUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('Backend unavailable', { cause })
    this.name = 'BackendUnavailableError'
  }
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
  }
}

// ---- Session storage -------------------------------------------------------------------------
// The session lives in localStorage so it survives closing the browser (CA-13.2).

type Listener = (session: Session | null, reason: 'login' | 'logout' | 'expired' | 'refresh') => void
const listeners = new Set<Listener>()

export function onSessionChange(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

function emit(session: Session | null, reason: Parameters<Listener>[1]): void {
  for (const listener of listeners) listener(session, reason)
}

export function saveTokens(tokens: TokenResponse, reason: 'login' | 'refresh' = 'login'): Session {
  const session: Session = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: Date.now() + tokens.expires_in * 1000,
    usuario: tokens.usuario,
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  emit(session, reason)
  return session
}

export function clearSession(reason: 'logout' | 'expired'): void {
  if (!loadSession()) return
  localStorage.removeItem(SESSION_KEY)
  emit(null, reason)
}

// ---- Token renewal ---------------------------------------------------------------------------

let refreshing: Promise<boolean> | null = null

/** Renews the session once, even if several requests ask at the same time. */
function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const session = loadSession()
    if (!session) return false
    try {
      const response = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.ok) {
        saveTokens((await response.json()) as TokenResponse, 'refresh')
        return true
      }
      if (response.status === 401) clearSession('expired') // CA-13.3
      return false
    } catch {
      return false // network trouble: keep the session and try again later
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

function send(path: string, init: RequestInit, token: string | undefined): Promise<Response> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return fetch(`${API_URL}${path}`, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
}

/** fetch() against the gateway. Adds the session, renews it when needed and falls back to guest. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let session = loadSession()
  if (session && Date.now() > session.expires_at - RENEW_MARGIN_MS) {
    await refreshSession()
    session = loadSession()
  }

  let response: Response
  try {
    response = await send(path, init, session?.access_token)
    if (response.status === 401 && session) {
      const renewed = await refreshSession()
      response = await send(path, init, renewed ? loadSession()?.access_token : undefined)
    }
  } catch (error) {
    throw new BackendUnavailableError(error)
  }
  // Spec 009, RNF-41: the Pages proxy could not reach the tunnel. Not a backend 5xx (503 means YouTube).
  if (response.headers.get(TUNNEL_DOWN_HEADER) === 'down') throw new BackendUnavailableError()
  return response
}

export async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = `HTTP ${response.status}`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') detail = body.detail
    } catch {
      // keep the generic message
    }
    throw new ApiError(response.status, detail)
  }
  return (await response.json()) as T
}

export function jsonBody(data: unknown): RequestInit {
  return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
}
