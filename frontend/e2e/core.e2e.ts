// Spec 001: voice core, end to end.

import { MESSAGES } from '../src/commands/systemCommands'
import { ask, expect, sayIgnored, startRaddan, test } from './voice'

test.beforeEach(async ({ page }) => {
  await startRaddan(page)
})

test('greets and answers its name (HU-01, HU-02)', async ({ page }) => {
  expect(await page.evaluate(() => window.__raddan.spoken[0])).toBe(MESSAGES.greeting)
  expect(await ask(page, 'Raddan')).toBe(MESSAGES.listening)
  await expect(page.getByRole('status')).toContainText(/Escuchando|Te escucho/)
})

test('a command right after the wake word (HU-02, HU-04)', async ({ page }) => {
  expect(await ask(page, 'Raddan, ayuda')).toBe(MESSAGES.help)
  await expect(page.locator('.reply')).toContainText(MESSAGES.help)
})

test('the command can come in the next phrase (CA-02.3)', async ({ page }) => {
  await ask(page, 'Raddan')
  expect(await ask(page, 'qué hora es')).toMatch(/^(Son las|Es la) \d+/)
})

test('ignores phrases that are not for Raddan (CA-02.2)', async ({ page }) => {
  // The greeting is a question, which opens the 8 s reply window (CA-02.4): close it with a command first.
  await ask(page, 'Raddan, qué hora es')
  await sayIgnored(page, 'hola, cómo estás')
})

test('says when it did not understand (CA-05.1)', async ({ page }) => {
  expect(await ask(page, 'Raddan, cocodrilo azul trapecio')).toBe(MESSAGES.unknown)
})

test('"repite" says the last answer again (HU-04)', async ({ page }) => {
  const help = await ask(page, 'Raddan, ayuda')
  expect(await ask(page, 'Raddan, repite')).toBe(help)
})

test('tells the user by voice when the backend is down (RNF-05)', async ({ page }) => {
  await page.route('**/api/assistant/**', (route) => route.abort('connectionrefused'))
  expect(await ask(page, 'Raddan, ayuda')).toBe(MESSAGES.backendDown)
})
