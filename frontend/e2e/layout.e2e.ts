// Spec 008: every view fits in one screen (RNF-37) and "baja" / "sube" reach the rest (HU-26, RNF-38).
// The content is deliberately long, like real YouTube titles and web pages.

import type { Page } from '@playwright/test'
import { MESSAGES } from '../src/commands/systemCommands'
import { ask, expect, startRaddan, test } from './voice'

const LONG = 'con una explicación detallada paso a paso para principiantes y consejos de los expertos'
const VIDEOS = [1, 2, 3, 4, 5].map((n) => ({
  id: `largo${n}`,
  titulo: `Receta ${n}: cómo preparar el ceviche peruano clásico en casa ${LONG}`,
  canal: 'Cocina Peruana con la Abuela Rosa',
  miniatura: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
  duracion_segundos: 1234,
}))
const WEB_RESULTS = [1, 2, 3, 4, 5].map((n) => ({
  titulo: `Horarios y precios de buses de Ayacucho a Lima, empresa número ${n}, actualizados ${LONG}`,
  url: `https://buses${n}.example/lima`,
  sitio: `www.buses${n}.example`,
  descripcion: `Consulta las salidas diarias, los precios de los pasajes y los servicios a bordo ${LONG}.`,
}))
const PARAGRAPH =
  'Los buses a Lima salen todos los días desde el terminal terrestre de Ayacucho, en la avenida ' +
  'Javier Pérez de Cuéllar. El viaje dura alrededor de nueve horas por la carretera Los Libertadores, ' +
  'que cruza la cordillera por encima de los cuatro mil metros, por lo que se recomienda llevar abrigo, ' +
  'agua y algún alimento ligero. Las empresas más conocidas ofrecen servicios de día y de noche, con ' +
  'asientos que se reclinan hasta ciento sesenta grados, y conviene comprar el pasaje con un día de ' +
  'anticipación, sobre todo en feriados largos y en Semana Santa, cuando la demanda crece mucho.'
const PAGE = {
  titulo: WEB_RESULTS[0].titulo,
  url: WEB_RESULTS[0].url,
  sitio: 'buses1.example',
  parrafos: [PARAGRAPH, PARAGRAPH, PARAGRAPH],
}

async function mockLongContent(page: Page) {
  await page.route('**/api/media/youtube/search**', (route) =>
    route.fulfill({ json: { consulta: 'ceviche', resultados: VIDEOS }, headers: { 'X-Cache': 'HIT' } }),
  )
  await page.route('**/api/media/web/search**', (route) =>
    route.fulfill({ json: { consulta: 'buses', pagina: 1, proveedor: 'wikipedia', resultados: WEB_RESULTS } }),
  )
  await page.route('**/api/media/web/read**', (route) => route.fulfill({ json: PAGE }))
}

/** RNF-37: the document is never taller than the window. */
async function expectNoPageScroll(page: Page, view: string) {
  const sizes = await page.evaluate(() => ({ content: document.documentElement.scrollHeight, window: innerHeight }))
  expect(sizes.content, `${view}: the page must not scroll`).toBeLessThanOrEqual(sizes.window)
}

/** Nothing in the stage may be cut off either, unless the user scrolls it on purpose. */
async function expectStageFits(page: Page, view: string) {
  const stage = page.locator('.stage')
  const fits = await stage.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)
  expect(fits, `${view}: the stage content must fit`).toBe(true)
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
]) {
  test(`CA-25.1: every view fits in ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size)
    await mockLongContent(page)
    await page.goto('/')
    await expectNoPageScroll(page, 'setup')

    await startRaddan(page)
    await expectNoPageScroll(page, 'home')
    await expectStageFits(page, 'home')

    await ask(page, 'Raddan, busca videos de ceviche')
    await expect(page.locator('.stage-videos')).toBeVisible()
    await expectNoPageScroll(page, 'video results')
    await expectStageFits(page, 'video results')

    await ask(page, 'Raddan, pon el segundo')
    // CA-25.3: the video and its list are on screen together.
    await expect(page.locator('.stage-video .player')).toBeVisible()
    await expect(page.locator('.stage-video .side-list')).toBeVisible()
    await expectNoPageScroll(page, 'video playing')
    await expectStageFits(page, 'video playing')

    await ask(page, 'Raddan, busca en internet horarios de buses a Lima')
    await expectNoPageScroll(page, 'web results')
    await expectStageFits(page, 'web results')

    await ask(page, 'Raddan, abre el primero')
    // CA-25.4: one paragraph at a time.
    await expect(page.getByRole('article').locator('.reader-body p')).toHaveCount(1)
    // CA-25.7: each long paragraph is split at sentence ends, so there are more than 3 pieces.
    await expect(page.getByText(/^Párrafo 1 de [4-9]$/)).toBeVisible()
    await expectNoPageScroll(page, 'reader')
    await expectStageFits(page, 'reader')
  })
}

test('CA-26.1 to CA-26.3, RNF-38: with the largest text, "baja" and "sube" reach everything', async ({ page }) => {
  test.setTimeout(60_000) // up to 20 spoken commands
  await page.setViewportSize({ width: 1280, height: 720 })
  await mockLongContent(page)
  await startRaddan(page)
  // Largest text size allowed by the preferences (spec 004): 40 px.
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '40px'
  })
  await ask(page, 'Raddan, busca videos de ceviche')
  await expectNoPageScroll(page, 'large text')

  const stage = page.locator('.stage')
  const scrollTop = () => stage.evaluate((el) => el.scrollTop)
  expect(await stage.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)

  expect(await ask(page, 'Raddan, sube')).toBe(MESSAGES.atStart)
  let previous = await scrollTop()
  let answer = ''
  for (let i = 0; i < 20 && answer !== MESSAGES.atEnd; i++) {
    answer = await ask(page, 'Raddan, baja')
    await page.waitForTimeout(400) // smooth scrolling
    const now = await scrollTop()
    if (answer !== MESSAGES.atEnd) {
      expect(answer).toBe(MESSAGES.scrolledDown)
      expect(now).toBeGreaterThan(previous)
    }
    previous = now
  }
  expect(answer).toBe(MESSAGES.atEnd)
  // The last result is now reachable on screen.
  await expect(page.getByRole('button', { name: /Receta 5/ })).toBeInViewport()

  expect(await ask(page, 'Raddan, más arriba')).toBe(MESSAGES.scrolledUp)
  await page.waitForTimeout(400)
  expect(await scrollTop()).toBeLessThan(previous)
})

/** RNF-43: on a phone nothing sticks out to the sides. */
async function expectNoSideOverflow(page: Page, view: string) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    stage: (document.querySelector('.stage') as HTMLElement | null)?.scrollWidth ?? 0,
    stageBox: (document.querySelector('.stage') as HTMLElement | null)?.clientWidth ?? 0,
    window: innerWidth,
  }))
  expect(widths.page, `${view}: the page must not scroll sideways`).toBeLessThanOrEqual(widths.window)
  expect(widths.stage, `${view}: the stage must not be wider than the phone`).toBeLessThanOrEqual(widths.stageBox + 1)
}

/** RNF-43: two boxes on screen at the same time must not cover each other. */
async function expectApart(page: Page, first: string, second: string) {
  const a = await page.locator(first).boundingBox()
  const b = await page.locator(second).boundingBox()
  expect(a && b, `${first} and ${second} must be on screen`).toBeTruthy()
  const overlap = a!.y < b!.y + b!.height && b!.y < a!.y + a!.height && a!.x < b!.x + b!.width && b!.x < a!.x + a!.width
  expect(overlap, `${first} must not cover ${second}`).toBe(false)
}

test('CA-25.10, RNF-43: on a phone everything goes in one column, without overlaps', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockLongContent(page)
  await startRaddan(page)
  // The orb keeps its HUD and the 3D orbit on a phone; the examples sit still below it.
  await expect(page.locator('.home .hud')).toBeVisible()
  await expect(page.locator('.home .orbit-ring-outer')).toBeVisible()
  await expectApart(page, '.home .orbit-center', '.home .orbit-hints')
  await expectStageFits(page, 'home')
  await expectNoPageScroll(page, 'home')
  await expectNoSideOverflow(page, 'home')
  await expectApart(page, '.exchange .heard', '.exchange .reply')

  await ask(page, 'Raddan, busca videos de ceviche')
  await expectNoSideOverflow(page, 'video results')

  await ask(page, 'Raddan, pon el segundo')
  await page.waitForTimeout(600) // the cards' entrance animation (CA-25.8)
  await expectNoPageScroll(page, 'video playing')
  await expectNoSideOverflow(page, 'video playing')
  await expectApart(page, '.stage-video .player', '.stage-video .side-list')

  await ask(page, 'Raddan, busca en internet horarios de buses a Lima')
  await ask(page, 'Raddan, abre el primero')
  await expectNoPageScroll(page, 'reader')
  await expectNoSideOverflow(page, 'reader')
  await expectApart(page, '.stage .player', '.stage .reader')
})
