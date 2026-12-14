import { describe, expect, it } from 'vitest'
import type { Intent } from '../api/assistant'
import type { Page, WebResult } from '../api/web'
import {
  describeResults,
  describeSummary,
  isWebIntent,
  openReader,
  readerStep,
  resolveInContext,
  MAX_FRAGMENT_CHARS,
  resultAt,
  splitParagraphs,
  WEB_MESSAGES,
  type WebContext,
} from './web'

const result = (n: number, sitio = `www.sitio${n}.pe`): WebResult => ({
  titulo: `Título ${n}`,
  url: `https://sitio${n}.pe/`,
  sitio,
  descripcion: '',
})

const page: Page = {
  titulo: 'Arguedas',
  url: 'https://es.wikipedia.org/wiki/Arguedas',
  sitio: 'es.wikipedia.org',
  parrafos: ['Uno.', 'Dos.', 'Tres.', 'Cuatro.'],
}

const intent = (intencion: string, parametros: Intent['parametros'] = {}): Intent => ({
  intencion,
  parametros,
  confianza: 1,
})

describe('questions (HU-10)', () => {
  it('CA-10.1: reads the summary and says the source', () => {
    expect(describeSummary({ titulo: 'F', extracto: 'Es un proceso.', url: 'u', fuente: 'Wikipedia' })).toBe(
      'Según Wikipedia: Es un proceso.',
    )
  })
})

describe('search results (HU-11)', () => {
  it('CA-11.1: reads number, title and site, without "www"', () => {
    expect(describeResults([result(1), result(2)], 1, 'buses')).toBe(
      'Encontré 2 resultados. 1: Título 1, de sitio1.pe. 2: Título 2, de sitio2.pe. ¿Cuál abro?',
    )
  })

  it('CA-11.2: the next page is introduced as such', () => {
    expect(describeResults([result(6)], 2, 'buses')).toMatch(/^Estos son los siguientes resultados\. 1: Título 6/)
    expect(describeResults([], 2, 'buses')).toBe(WEB_MESSAGES.noMoreResults)
    expect(describeResults([], 1, 'buses')).toBe(WEB_MESSAGES.noResults('buses'))
  })

  it('finds a result by its spoken number', () => {
    expect(resultAt([result(1), result(2)], 2)?.titulo).toBe('Título 2')
    expect(resultAt([result(1)], 0)).toBeNull()
    expect(resultAt([result(1)], 3)).toBeNull()
  })
})

describe('reader mode (HU-12)', () => {
  it('CA-12.1: opening reads the title and the first paragraph', () => {
    expect(openReader(page)).toEqual({ reader: { page, index: 0 }, say: 'Arguedas. Uno.' })
  })

  it('CA-12.2: continue, repeat, start over and previous', () => {
    const start = openReader(page).reader
    const next = readerStep('lectura_continuar', start)
    expect(next).toEqual({ reader: { page, index: 1 }, say: 'Dos.' })
    expect(readerStep('lectura_repetir', next.reader).say).toBe('Dos.')
    expect(readerStep('lectura_anterior', next.reader).say).toBe('Uno.')
    expect(readerStep('lectura_anterior', start).say).toBe(WEB_MESSAGES.firstParagraph)
    expect(readerStep('lectura_inicio', { page, index: 3 })).toEqual({ reader: { page, index: 0 }, say: 'Uno.' })
  })

  it('says when the page is over', () => {
    const last = { page, index: 3 }
    expect(readerStep('lectura_continuar', last)).toEqual({ reader: last, say: WEB_MESSAGES.endOfPage })
  })

  it('"resúmelo" reads the first 3 paragraphs and continues after them', () => {
    const summary = readerStep('lectura_resumir', { page, index: 0 })
    expect(summary).toEqual({ reader: { page, index: 2 }, say: 'Uno. Dos. Tres.' })
    expect(readerStep('lectura_continuar', summary.reader).say).toBe('Cuatro.')
  })
})

describe('long paragraphs (spec 008, CA-25.7)', () => {
  const sentence = (n: number) => `Esta es la oración número ${n} de un párrafo muy largo de una página web.`
  const long = Array.from({ length: 20 }, (_, i) => sentence(i + 1)).join(' ')

  it('keeps short paragraphs as they are', () => {
    expect(splitParagraphs(['Uno.', 'Dos.'])).toEqual(['Uno.', 'Dos.'])
  })

  it('splits a long paragraph at the end of sentences, without losing text', () => {
    const pieces = splitParagraphs([long])
    expect(pieces.length).toBeGreaterThan(1)
    for (const piece of pieces) {
      expect(piece.length).toBeLessThanOrEqual(MAX_FRAGMENT_CHARS)
      expect(piece.endsWith('.')).toBe(true)
    }
    expect(pieces.join(' ')).toBe(long)
  })

  it('splits a single very long sentence by words', () => {
    const words = Array.from({ length: 150 }, (_, i) => `palabra${i}`).join(' ')
    const pieces = splitParagraphs([words])
    expect(pieces.every((p) => p.length <= MAX_FRAGMENT_CHARS)).toBe(true)
    expect(pieces.join(' ')).toBe(words)
  })

  it('the reader counts and reads the pieces', () => {
    const { reader, say } = openReader({ ...page, parrafos: [long, 'Final.'] })
    expect(reader.page.parrafos.length).toBeGreaterThan(2)
    expect(reader.page.parrafos.at(-1)).toBe('Final.')
    expect(say).toBe(`Arguedas. ${reader.page.parrafos[0]}`)
  })
})

describe('resolveInContext (plan §3)', () => {
  const reading: WebContext = { panel: 'web', readerOpen: true, videoPlaying: false }
  const watching: WebContext = { panel: 'youtube', readerOpen: false, videoPlaying: true }

  it('"abre el tercero" opens a web result when the web list is on screen', () => {
    const open = intent('youtube_reproducir_indice', { indice: 3 })
    expect(resolveInContext(open, { panel: 'web', readerOpen: false, videoPlaying: false })).toEqual(
      intent('web_abrir', { indice: 3 }),
    )
    expect(resolveInContext(open, watching)).toBe(open)
  })

  it('spec 008, CA-25.5: "abre el tercero" opens favorite 3 when the favorites are on screen', () => {
    const open = intent('youtube_reproducir_indice', { indice: 3 })
    expect(resolveInContext(open, { panel: 'favoritos', readerOpen: false, videoPlaying: true })).toEqual(
      intent('favorito_abrir', { indice: 3 }),
    )
  })

  it.each([
    ['video_reanudar', 'lectura_continuar'],
    ['video_siguiente', 'lectura_continuar'],
    ['video_anterior', 'lectura_anterior'],
    ['video_pausar', 'lectura_pausar'],
    ['cancelar', 'lectura_pausar'],
  ])('while reading, %s means %s', (said, meant) => {
    expect(resolveInContext(intent(said), reading).intencion).toBe(meant)
  })

  it('with a video playing, the video keeps those commands', () => {
    for (const said of ['video_reanudar', 'video_siguiente', 'video_pausar', 'cancelar']) {
      expect(resolveInContext(intent(said), { ...reading, videoPlaying: true }).intencion).toBe(said)
    }
  })

  it('"para" pauses the video when no page is open', () => {
    expect(resolveInContext(intent('lectura_pausar'), watching).intencion).toBe('video_pausar')
    expect(resolveInContext(intent('lectura_pausar'), reading).intencion).toBe('lectura_pausar')
  })

  it('knows which intents belong to the web', () => {
    expect(isWebIntent('lectura_volver')).toBe(true)
    expect(isWebIntent('web_abrir')).toBe(true)
    expect(isWebIntent('video_pausar')).toBe(false)
  })
})
