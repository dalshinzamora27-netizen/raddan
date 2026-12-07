// Client for the media service (spec 002, RF-07).

import type { Video } from '../commands/youtube'
import { API_URL, BackendUnavailableError } from './assistant'
const TIMEOUT_MS = 8000

export class YoutubeUnavailableError extends Error {
  name = 'YoutubeUnavailableError'
}

export class SearchQuotaError extends Error {
  name = 'SearchQuotaError'
}

export async function searchVideos(query: string): Promise<Video[]> {
  let response: Response
  try {
    response = await fetch(`${API_URL}/api/media/youtube/search?q=${encodeURIComponent(query.slice(0, 200))}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    throw new BackendUnavailableError(error)
  }
  if (response.status === 429) throw new SearchQuotaError()
  if (response.status === 503) throw new YoutubeUnavailableError()
  if (!response.ok) throw new BackendUnavailableError(`HTTP ${response.status}`)
  const body = (await response.json()) as { resultados: Video[] }
  return body.resultados
}
