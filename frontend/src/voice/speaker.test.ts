import { describe, expect, it } from 'vitest'
import { splitForSpeech } from './speaker'

describe('splitForSpeech', () => {
  it('keeps short texts in one piece', () => {
    expect(splitForSpeech('Hola. ¿Qué tal?')).toEqual(['Hola. ¿Qué tal?'])
  })

  it('groups whole sentences without passing the limit', () => {
    const text = 'Primera frase corta. Segunda frase corta. Tercera frase corta.'
    expect(splitForSpeech(text, 45)).toEqual(['Primera frase corta. Segunda frase corta.', 'Tercera frase corta.'])
  })

  it('cuts a very long sentence at a comma or a space', () => {
    const text = `${'palabra '.repeat(30).trim()}, final de la frase.`
    const chunks = splitForSpeech(text, 60)
    expect(chunks.every((c) => c.length <= 60)).toBe(true)
    expect(chunks.join(' ')).toBe(text)
  })

  it('does not cut inside domains or decimals', () => {
    const text = 'Abre buses.example ahora. El pasaje cuesta 3.5 soles.'
    expect(splitForSpeech(text, 30)).toEqual(['Abre buses.example ahora.', 'El pasaje cuesta 3.5 soles.'])
  })

  it('never loses text', () => {
    const text = 'José María Arguedas (1911-1969) fue un narrador peruano. Escribió «Los ríos profundos». ¡Gran obra!'
    expect(splitForSpeech(text, 50).join(' ')).toBe(text)
  })
})
