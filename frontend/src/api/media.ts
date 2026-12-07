// Client for the media service, through the gateway (spec 002, RF-07).

import type { Video } from '../commands/youtube'
import { apiFetch, BackendUnavailableError } from './http'

export class YoutubeUnavailableError extends Error {
  name = 'YoutubeUnavailableError'
}

export class SearchQuotaError extends Error {
  name = 'SearchQuotaError'
}

export async function searchVideos(query: string): Promise<Video[]> {
  const response = await apiFetch(`/api/media/youtube/search?q=${encodeURIComponent(query.slice(0, 200))}`)
  if (response.status === 429) throw new SearchQuotaError()
  if (response.status === 503) throw new YoutubeUnavailableError()
  if (!response.ok) throw new BackendUnavailableError(`HTTP ${response.status}`)
  const body = (await response.json()) as { resultados: Video[] }
  return body.resultados
}
