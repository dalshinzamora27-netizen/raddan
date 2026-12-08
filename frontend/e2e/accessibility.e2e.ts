// RNF-04 / CA-18.4: no serious or critical WCAG 2.1 AA violations on the main screens.

import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { mockExternalServices } from './fixtures'
import { ask, expect, startRaddan, test } from './voice'

async function seriousViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)
}

test('setup screen', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Comenzar' })).toBeVisible()
  expect(await seriousViolations(page)).toEqual([])
})

test('main screen with video and web results', async ({ page }) => {
  await mockExternalServices(page)
  await startRaddan(page)
  await ask(page, 'Raddan, busca videos de ceviche')
  expect(await seriousViolations(page)).toEqual([])
  await ask(page, 'Raddan, busca en internet buses')
  await ask(page, 'Raddan, abre el primero')
  expect(await seriousViolations(page)).toEqual([])
})

test('account screen, also in high contrast', async ({ page }) => {
  await startRaddan(page)
  await page.getByRole('button', { name: 'Cuenta' }).click()
  expect(await seriousViolations(page)).toEqual([])
  await page.evaluate(() => document.documentElement.classList.add('alto-contraste'))
  expect(await seriousViolations(page)).toEqual([])
})
