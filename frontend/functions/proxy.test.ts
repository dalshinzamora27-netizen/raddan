import { describe, expect, it, vi } from 'vitest'
import { forward, TUNNEL_DOWN_HEADER } from './proxy'

const BACKEND = 'https://tunel-de-prueba.trycloudflare.com'

describe('Pages proxy (spec 009)', () => {
  it('RF-37: forwards path, query, method, headers and body to the backend', async () => {
    const send = vi.fn(async () => new Response('{"ok":true}', { status: 201 }))
    const request = new Request('https://raddan.pages.dev/api/users/me/favorites?x=1', {
      method: 'POST',
      headers: { Authorization: 'Bearer abc', 'Content-Type': 'application/json' },
      body: '{"video_id":"v1"}',
    })

    const response = await forward(request, BACKEND, send)

    expect(response.status).toBe(201)
    const [target, init] = send.mock.calls[0] as unknown as [URL, RequestInit]
    expect(target.toString()).toBe(`${BACKEND}/api/users/me/favorites?x=1`)
    expect(init.method).toBe('POST')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer abc')
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"video_id":"v1"}')
  })

  it('RF-37: a GET has no body', async () => {
    const send = vi.fn(async () => new Response('[]'))
    await forward(new Request('https://raddan.pages.dev/api/media/youtube/search?q=ceviche'), BACKEND, send)
    const [, init] = send.mock.calls[0] as unknown as [URL, RequestInit]
    expect(init.body).toBeUndefined()
  })

  it('keeps the backend answer as it is, 5xx included', async () => {
    const send = vi.fn(async () => new Response('{"detail":"YouTube"}', { status: 503 }))
    const response = await forward(new Request('https://raddan.pages.dev/api/x'), BACKEND, send)
    expect(response.status).toBe(503)
    expect(response.headers.get(TUNNEL_DOWN_HEADER)).toBeNull()
  })

  it('RNF-41: an unreachable tunnel answers 502 marked as tunnel down', async () => {
    const send = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    const response = await forward(new Request('https://raddan.pages.dev/api/x'), BACKEND, send)
    expect(response.status).toBe(502)
    expect(response.headers.get(TUNNEL_DOWN_HEADER)).toBe('down')
  })

  it('RNF-41: a tunnel that does not answer in time is cut', async () => {
    const send = vi.fn(
      (_: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    )
    const response = await forward(new Request('https://raddan.pages.dev/api/x'), BACKEND, send, 50)
    expect(response.status).toBe(502)
  })

  it('a BACKEND_URL with a BOM or a trailing newline still works', async () => {
    const send = vi.fn(async () => new Response('{}'))
    await forward(new Request('https://raddan.pages.dev/api/x'), `\uFEFF${BACKEND}\r\n`, send)
    const [target] = send.mock.calls[0] as unknown as [URL]
    expect(target.toString()).toBe(`${BACKEND}/api/x`)
  })

  it('an invalid BACKEND_URL answers tunnel down instead of failing', async () => {
    const response = await forward(new Request('https://raddan.pages.dev/api/x'), 'no es una url', vi.fn())
    expect(response.headers.get(TUNNEL_DOWN_HEADER)).toBe('down')
  })

  it('without BACKEND_URL it answers tunnel down', async () => {
    const response = await forward(new Request('https://raddan.pages.dev/api/x'), undefined, vi.fn())
    expect(response.headers.get(TUNNEL_DOWN_HEADER)).toBe('down')
  })
})
