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
  resultAt,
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
