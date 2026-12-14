// Spec 009: deployment on Cloudflare Pages with the backend behind a tunnel.

import { MESSAGES } from '../src/commands/systemCommands'
import { ask, expect, startRaddan, test } from './voice'

test('CA-27.3: with the tunnel down, Raddan says it cannot connect instead of staying "thinking"', async ({ page }) => {
  // What the Pages proxy answers when the tunnel does not respond (functions/proxy.ts, RNF-41).
  await page.route(/^https?:\/\/[^/]+\/api\//, (route) =>
    route.fulfill({ status: 502, headers: { 'X-Raddan-Tunnel': 'down' }, json: { detail: 'Backend no disponible' } }),
  )
  await startRaddan(page)
  expect(await ask(page, 'Raddan, busca videos de ceviche')).toBe(MESSAGES.backendDown)
})

// Smoke test against the real deployment. Run it with:  RADDAN_URL_PUBLICA=https://raddan.pages.dev npx playwright test despliegue
const PUBLIC_URL = process.env.RADDAN_URL_PUBLICA

test.describe('public deployment (CA-27.1, CA-27.2)', () => {
  test.skip(!PUBLIC_URL, 'Only with RADDAN_URL_PUBLICA')
  test.use({ baseURL: PUBLIC_URL })
  test.setTimeout(90_000)

  test('videos, internet, reading and the AI work from the public link', async ({ page }) => {
    await startRaddan(page)
    expect(page.url()).toMatch(/^https:\/\//)

    expect(await ask(page, 'Raddan, busca videos de cocina peruana')).toMatch(/^Encontré \d+ videos/)
    await expect(page.locator('.stage-videos')).toBeVisible()

    expect(await ask(page, 'Raddan, busca en internet Machu Picchu')).toMatch(/^Encontré \d+ resultados/)
    const reading = await ask(page, 'Raddan, abre el primero')
    expect(reading.length).toBeGreaterThan(40)
    await expect(page.getByText(/^Párrafo 1 de \d+$/)).toBeVisible()

    // A free phrase the rules do not know: it goes to the AI (spec 007) through the tunnel. The AI may search
    // or play the first result directly; either way it understood.
    expect(await ask(page, 'Raddan, oye me gustaría ver algo de música criolla peruana')).toMatch(
      /^(Encontré \d+ videos|Reproduciendo)/,
    )
  })
})
