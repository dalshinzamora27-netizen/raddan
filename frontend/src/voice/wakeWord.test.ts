import { describe, expect, it } from 'vitest'
import { containsWakeWord, initialWakeState, isCancelCommand, processPhrase, WAKE_WINDOW_MS } from './wakeWord'

const NOW = 1_000_000

describe('processPhrase (HU-02)', () => {
  it('CA-02.1: executes the command that follows the wake word', () => {
    const { result } = processPhrase('Raddan, ayuda', NOW, initialWakeState)
    expect(result).toEqual({ kind: 'command', text: 'ayuda' })
  })

  it.each(['Radán ayuda', 'radan ayuda', 'Oye Raddan, ayuda', 'bueno raddan ayuda', 'RADDAN AYUDA'])(
    'recognizes common transcriptions of the wake word: %s',
    (phrase) => {
      const { result } = processPhrase(phrase, NOW, initialWakeState)
      expect(result.kind).toBe('command')
      if (result.kind === 'command') expect(result.text.toLowerCase()).toBe('ayuda')
    },
  )

  it('CA-02.2: ignores phrases without the wake word', () => {
    const { result } = processPhrase('pásame la sal', NOW, initialWakeState)
    expect(result).toEqual({ kind: 'ignored' })
  })

  it('does not trigger on words that only contain the wake word', () => {
    const { result } = processPhrase('el radiador está caliente', NOW, initialWakeState)
    expect(result).toEqual({ kind: 'ignored' })
  })

  it('CA-02.3: the wake word alone opens an 8 second window', () => {
    const first = processPhrase('Raddan', NOW, initialWakeState)
    expect(first.result).toEqual({ kind: 'wake-only' })

    const second = processPhrase('ayuda', NOW + WAKE_WINDOW_MS - 1, first.state)
    expect(second.result).toEqual({ kind: 'command', text: 'ayuda' })
    expect(second.state.awaitingUntil).toBeNull()
  })

  it('CA-02.3: after 8 seconds, phrases without the wake word are ignored again', () => {
    const first = processPhrase('Raddan', NOW, initialWakeState)
    const late = processPhrase('ayuda', NOW + WAKE_WINDOW_MS + 1, first.state)
    expect(late.result).toEqual({ kind: 'ignored' })
    expect(late.state.awaitingUntil).toBeNull()
  })
})

describe('containsWakeWord (CA-08.2)', () => {
  it('detects the wake word in a phrase that is still being spoken', () => {
    expect(containsWakeWord('y entonces se fríe el pollo Raddan pau')).toBe(true)
    expect(containsWakeWord('Raddan')).toBe(true)
  })

  it('ignores phrases without it', () => {
    expect(containsWakeWord('y entonces se fríe el pollo')).toBe(false)
  })
})

describe('isCancelCommand (CA-03.3)', () => {
  it.each(['cancela', 'detente', 'basta', 'para', 'Silencio', 'deja de leer'])('accepts %s', (text) => {
    expect(isCancelCommand(text)).toBe(true)
  })

  it('rejects other commands', () => {
    expect(isCancelCommand('ayuda')).toBe(false)
  })
})
