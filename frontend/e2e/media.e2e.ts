// Specs 002 and 003: YouTube, questions, web search and reader mode, end to end.

import { YT_MESSAGES } from '../src/commands/youtube'
import { WEB_MESSAGES } from '../src/commands/web'
import { mockExternalServices, PAGE, SUMMARY, VIDEOS } from './fixtures'
import { ask, expect, startRaddan, test } from './voice'

test.beforeEach(async ({ page }) => {
  await mockExternalServices(page)
  await startRaddan(page)
})

test('searches videos and plays the one chosen by number (HU-06, HU-07)', async ({ page }) => {
  const answer = await ask(page, 'Raddan, busca videos de ceviche')
  expect(answer).toMatch(/^Encontré 5 videos\. 1: Ceviche clásico paso 1\./)
  await expect(page.getByRole('list').getByRole('button')).toHaveCount(5)

  expect(await ask(page, 'Raddan, pon el segundo')).toBe(YT_MESSAGES.playing(VIDEOS[1].titulo))
  await expect(page.getByRole('button', { name: /Ceviche clásico paso 2/ })).toHaveAttribute('aria-current', 'true')
})

test('answers a question with Wikipedia and names the source (CA-10.1)', async ({ page }) => {
  expect(await ask(page, 'Raddan, ¿qué es la fotosíntesis?')).toBe(`Según Wikipedia: ${SUMMARY.extracto}`)
})

test('falls back to a web search when Wikipedia has no article (CA-10.2)', async ({ page }) => {
  expect(await ask(page, 'Raddan, qué es el chuño')).toMatch(/^Encontré 2 resultados\./)
})

test('web search, reader mode and reading commands (HU-11, HU-12)', async ({ page }) => {
  const results = await ask(page, 'Raddan, busca en internet horarios de buses a Lima')
  expect(results).toBe(
    'Encontré 2 resultados. 1: Horarios de buses a Lima, de buses.example. 2: Terminal terrestre, de terminal.example. ¿Cuál abro?',
  )

  // "abre el primero" means the web list now, not the YouTube one (plan §3).
  expect(await ask(page, 'Raddan, abre el primero')).toBe(`${PAGE.titulo}. ${PAGE.parrafos[0]}`)
  const reader = page.getByRole('article')
  await expect(reader.getByRole('heading', { name: PAGE.titulo })).toBeVisible()
  await expect(reader.locator('p.is-current')).toHaveText(PAGE.parrafos[0])

  expect(await ask(page, 'Raddan, sigue leyendo')).toBe(PAGE.parrafos[1])
  await expect(reader.locator('p.is-current')).toHaveText(PAGE.parrafos[1])
  // Without a video playing, "continúa" also continues reading.
  expect(await ask(page, 'Raddan, continúa')).toBe(PAGE.parrafos[2])
  expect(await ask(page, 'Raddan, sigue leyendo')).toBe(WEB_MESSAGES.endOfPage)
  expect(await ask(page, 'Raddan, lee desde el principio')).toBe(PAGE.parrafos[0])

  expect(await ask(page, 'Raddan, vuelve a los resultados')).toBe(WEB_MESSAGES.backToResults)
  await expect(page.getByRole('button', { name: /Terminal terrestre/ })).toBeVisible()
})

test('a page that cannot be read (CA-12.3)', async ({ page }) => {
  await page.route('**/api/media/web/read**', (route) =>
    route.fulfill({ status: 422, json: { detail: 'No puedo leer esa página. Elige otro resultado' } }),
  )
  await ask(page, 'Raddan, busca en internet buses')
  expect(await ask(page, 'Raddan, abre el segundo')).toBe(WEB_MESSAGES.unreadable)
})
