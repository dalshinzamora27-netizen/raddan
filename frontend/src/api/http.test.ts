import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiFetch, BackendUnavailableError } from './http'

afterEach(() => vi.unstubAllGlobals())

describe('apiFetch and the Pages proxy (spec 009, RNF-41)', () => {
  it('a response marked "tunnel down" means the backend is unavailable', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 502, headers: { 'X-Raddan-Tunnel': 'down' } }))
    await expect(apiFetch('/api/x')).rejects.toBeInstanceOf(BackendUnavailableError)
  })

  it('a backend 503 (YouTube unavailable) still reaches the caller', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 503 }))
    expect((await apiFetch('/api/x')).status).toBe(503)
  })
})
