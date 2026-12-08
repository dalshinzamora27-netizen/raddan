// Test doubles for the Web Speech API and helpers to "talk" to Raddan (spec 006, CA-18.1).

import { test as base, expect, type Page } from '@playwright/test'

interface RaddanTestApi {
  spoken: string[]
  hear(text: string): void
  quiet(): boolean
}

declare global {
  interface Window {
    __raddan: RaddanTestApi
  }
}

// Runs in the page before Raddan's own code.
function installVoiceDoubles() {
  const ECHO_GUARD_MS = 450 // a little more than Raddan's 400 ms guard (CA-03.3)
  const spoken: string[] = []
  const listening: FakeRecognition[] = []
  let speaking = 0
  let lastEnd = 0

  type Result = { transcript: string }[] & { isFinal: boolean }

  class FakeRecognition {
    lang = ''
    continuous = false
    interimResults = false
    onresult: ((event: { resultIndex: number; results: Result[] }) => void) | null = null
    onerror: ((event: { error: string }) => void) | null = null
    onend: (() => void) | null = null
    results: Result[] = []
    start() {
      listening.push(this)
    }
    stop() {
      listening.splice(listening.indexOf(this), 1)
    }
  }

  const fakeSynthesis = {
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null,
    speak(utterance: SpeechSynthesisUtterance) {
      spoken.push(utterance.text)
      speaking++
      setTimeout(() => {
        speaking--
        lastEnd = Date.now()
        utterance.onend?.(new Event('end') as SpeechSynthesisEvent)
      }, 20)
    },
    cancel() {},
    pause() {},
    resume() {},
    getVoices: () => [],
    addEventListener() {},
    removeEventListener() {},
  }

  const w = window as unknown as Record<string, unknown>
  w.SpeechRecognition = FakeRecognition
  w.webkitSpeechRecognition = FakeRecognition
  Object.defineProperty(window, 'speechSynthesis', { value: fakeSynthesis, configurable: true })

  window.__raddan = {
    spoken,
    // Like Chrome in continuous mode: every phrase is a new final result with a growing index.
    hear(text: string) {
      const recognition = listening[listening.length - 1]
      if (!recognition) throw new Error('Raddan is not listening')
      recognition.results.push(Object.assign([{ transcript: text }], { isFinal: true }))
      recognition.onresult?.({ resultIndex: recognition.results.length - 1, results: recognition.results })
    },
    quiet: () => speaking === 0 && Date.now() - lastEnd > ECHO_GUARD_MS,
  }
}

export const test = base.extend({
  // `provide` is Playwright's fixture callback (usually called `use`, which the React hooks lint rule misreads).
  page: async ({ page }, provide) => {
    await page.addInitScript(installVoiceDoubles)
    // The YouTube player is never loaded from the internet in tests (CA-18.3).
    await page.route(/youtube\.com|ytimg\.com/, (route) => route.abort())
    await provide(page)
  },
})

export { expect }

export async function waitUntilQuiet(page: Page) {
  await page.waitForFunction(() => window.__raddan.quiet())
}

/** Says a phrase to Raddan and returns everything Raddan answered. */
export async function ask(page: Page, phrase: string): Promise<string> {
  await waitUntilQuiet(page)
  const before = await page.evaluate(() => window.__raddan.spoken.length)
  await page.evaluate((text) => window.__raddan.hear(text), phrase)
  await page.waitForFunction((n) => window.__raddan.spoken.length > n && window.__raddan.quiet(), before)
  return page.evaluate((n) => window.__raddan.spoken.slice(n).join(' '), before)
}

/** Says a phrase that Raddan should not answer. */
export async function sayIgnored(page: Page, phrase: string) {
  await waitUntilQuiet(page)
  const before = await page.evaluate(() => window.__raddan.spoken.length)
  await page.evaluate((text) => window.__raddan.hear(text), phrase)
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => window.__raddan.spoken.length)).toBe(before)
}

/** Opens Raddan and presses "Comenzar", as the companion does the first time (CA-01.1). */
export async function startRaddan(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Comenzar' }).click()
  await page.waitForFunction(() => window.__raddan.spoken.length > 0)
  await waitUntilQuiet(page)
}
