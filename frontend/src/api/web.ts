// Client for the web module of the media service, through the gateway (spec 003, RF-12 to RF-14).

import { apiFetch, BackendUnavailableError } from './http'

export interface Summary {
  titulo: string
  extracto: string
  url: string
  fuente: string
}

export interface WebResult {
  titulo: string
  url: string
  sitio: string
  descripcion: string
}

export interface Page {
  titulo: string
  url: string
  sitio: string
  parrafos: string[]
}

export class WebUnavailableError extends Error {
  name = 'WebUnavailableError'
}

export class UnreadablePageError extends Error {
  name = 'UnreadablePageError'
}

const q = (text: string) => encodeURIComponent(text.slice(0, 200))

export async function getSummary(topic: string): Promise<Summary | null> {
  const response = await apiFetch(`/api/media/web/summary?q=${q(topic)}`)
  if (response.status === 404) return null
  if (response.status === 503) throw new WebUnavailableError()
  if (!response.ok) throw new BackendUnavailableError(`HTTP ${response.status}`)
  return (await response.json()) as Summary
}

export async function searchWeb(topic: string, page = 1): Promise<WebResult[]> {
  const response = await apiFetch(`/api/media/web/search?q=${q(topic)}&page=${page}`)
  if (response.status === 503) throw new WebUnavailableError()
  if (!response.ok) throw new BackendUnavailableError(`HTTP ${response.status}`)
  return ((await response.json()) as { resultados: WebResult[] }).resultados
}

export async function readPage(url: string): Promise<Page> {
  const response = await apiFetch(`/api/media/web/read?url=${encodeURIComponent(url)}`)
  // 400: address not allowed (RNF-14); 422: no readable text (CA-12.3). For the user, both mean the same.
  if (response.status === 400 || response.status === 422) throw new UnreadablePageError()
  if (!response.ok) throw new BackendUnavailableError(`HTTP ${response.status}`)
  return (await response.json()) as Page
}
