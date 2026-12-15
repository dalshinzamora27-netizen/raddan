// Spec 004: companion account, favorites, preferences and metrics, against the real users service.

import { ACC_MESSAGES } from '../src/commands/account'
import { mockExternalServices, VIDEOS } from './fixtures'
import { ask, expect, startRaddan, test } from './voice'

test('sign up, favorites, high contrast and metrics (HU-13 to HU-17)', async ({ page }) => {
  await mockExternalServices(page)
  await startRaddan(page)

  // HU-13: the companion creates the account.
  await page.getByRole('button', { name: 'Cuenta' }).click()
  await page.getByRole('tab', { name: 'Crear cuenta' }).click()
  await page.getByLabel('Nombre de la persona que usará Raddan').fill('Prueba E2E')
  await page.getByLabel('Correo').fill(`e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`)
  await page.getByLabel(/Contraseña/).fill('contrasena-segura-123')
  await page.getByRole('button', { name: 'Crear cuenta', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Prueba E2E' })).toBeVisible()
  // The greeting comes after the preferences load: wait for it, or it joins the next answer.
  await page.waitForFunction(() => window.__raddan.spoken.some((t) => t.startsWith('Sesión iniciada')))

  // HU-15: favorites, by voice.
  expect(await ask(page, 'Raddan, mis favoritos')).toBe(ACC_MESSAGES.noFavorites)
  await ask(page, 'Raddan, busca videos de ceviche')
  await ask(page, 'Raddan, pon el tercero')
  expect(await ask(page, 'Raddan, guarda en favoritos')).toBe(ACC_MESSAGES.saved(VIDEOS[2].titulo))
  expect(await ask(page, 'Raddan, mis favoritos')).toMatch(/^Tienes 1 favorito/)
  await expect(page.getByRole('heading', { name: 'Mis favoritos' })).toBeVisible()

  // HU-14: preferences, by voice.
  expect(await ask(page, 'Raddan, activa el alto contraste')).toBe(ACC_MESSAGES.contrastOn)
  await expect(page.locator('html')).toHaveClass(/alto-contraste/)

  // HU-17: every command was logged and the metrics screen shows it.
  await page.getByRole('button', { name: 'Prueba E2E' }).click()
  await page.getByRole('button', { name: 'Ver métricas' }).click()
  await expect(page.getByRole('heading', { name: 'Métricas de accesibilidad' })).toBeVisible()
  const total = page.locator('.tile').filter({ hasText: 'Comandos' }).locator('.tile-value')
  // The metrics are read from the replica, which may lag a few milliseconds behind (spec 004, plan).
  await expect(async () => {
    await page.getByRole('button', { name: 'Últimos 7 días' }).click()
    await page.getByRole('button', { name: 'Últimos 30 días' }).click()
    expect(Number(await total.textContent())).toBeGreaterThanOrEqual(5)
  }).toPass()
})
