// Web search and reader mode (spec 003): pure logic, tested with Vitest. The hook does the I/O.

import type { Intent } from '../api/assistant'
import type { Page, Summary, WebResult } from '../api/web'

export const WEB_MESSAGES = {
  searching: (topic: string) => `Buscando ${topic} en internet.`,
  noResults: (topic: string) => `No encontré resultados para ${topic}.`,
  noMoreResults: 'No hay más resultados.',
  noSearch: 'Primero pide una búsqueda, por ejemplo: "busca en internet horarios de buses a Lima".',
  resultOutOfRange: (count: number) => `Solo hay ${count} resultados. Elige un número del 1 al ${count}.`,
  opening: (title: string) => `Abriendo ${title}.`,
  unreadable: 'No puedo leer esa página. Elige otro resultado.',
  unavailable: 'La búsqueda en internet no está disponible en este momento. Intenta más tarde.',
  noPage: 'No hay ninguna página abierta. Pide una búsqueda y elige un resultado.',
  endOfPage: 'Llegamos al final de la página. Di "vuelve a los resultados" o pide otra cosa.',
  firstParagraph: 'Ya estás en el primer párrafo.',
  stopped: 'Dejo de leer. Di "sigue leyendo" para continuar.',
  backToResults: 'Volvemos a los resultados. ¿Cuál abro?',
  noResultsToReturn: 'No hay resultados a los que volver.',
} as const

// What the stage shows (spec 008, CA-25.2); it also decides what "abre el tercero" means.
export type WebPanel = 'youtube' | 'web' | 'favoritos'

export interface Reader {
  page: Page
  index: number
}

export interface WebState {
  query: string
  pageNumber: number
  results: WebResult[]
  reader: Reader | null
}

export const initialWebState: WebState = { query: '', pageNumber: 1, results: [], reader: null }

export const WEB_INTENTS = new Set([
  'web_pregunta',
  'web_buscar',
  'web_mas_resultados',
  'web_abrir',
  'lectura_continuar',
  'lectura_anterior',
  'lectura_pausar',
  'lectura_repetir',
  'lectura_inicio',
  'lectura_resumir',
  'lectura_volver',
])

export function isWebIntent(intent: string): boolean {
  return WEB_INTENTS.has(intent)
}

export function spokenSite(site: string): string {
  return site.replace(/^www\./, '')
}

// CA-10.1: the answer says where it comes from.
export function describeSummary(summary: Summary): string {
  return `Según ${summary.fuente}: ${summary.extracto}`
}

// CA-11.1: number, title and site of each result. Numbers always go from 1 to 5 on screen.
export function describeResults(results: WebResult[], pageNumber: number, topic: string): string {
  if (results.length === 0) return pageNumber > 1 ? WEB_MESSAGES.noMoreResults : WEB_MESSAGES.noResults(topic)
  const intro = pageNumber > 1 ? 'Estos son los siguientes resultados.' : `Encontré ${results.length} resultados.`
  const items = results.map((r, i) => `${i + 1}: ${r.titulo}, de ${spokenSite(r.sitio)}.`).join(' ')
  return `${intro} ${items} ¿Cuál abro?`
}

export function resultAt(results: WebResult[], index: number): WebResult | null {
  return Number.isInteger(index) && index >= 1 && index <= results.length ? results[index - 1] : null
}

// CA-12.1: on opening, read the title and the first paragraph.
export const MAX_FRAGMENT_CHARS = 400

// Spec 008, CA-25.7: long paragraphs are split at the end of a sentence, so each piece fits on one
// screen and is not too long to listen to. A sentence that is longer than the limit is split by words.
export function splitParagraphs(paragraphs: string[], max = MAX_FRAGMENT_CHARS): string[] {
  const pieces: string[] = []
  for (const paragraph of paragraphs) {
    if (paragraph.length <= max) {
      pieces.push(paragraph)
      continue
    }
    let current = ''
    const flush = () => {
      if (current) pieces.push(current)
      current = ''
    }
    for (const sentence of paragraph.split(/(?<=[.!?…])\s+/)) {
      const units = sentence.length <= max ? [sentence] : byWords(sentence, max)
      for (const unit of units) {
        if (current && current.length + 1 + unit.length > max) flush()
        current = current ? `${current} ${unit}` : unit
      }
    }
    flush()
  }
  return pieces
}

function byWords(text: string, max: number): string[] {
  const parts: string[] = []
  let current = ''
  for (const word of text.split(/\s+/)) {
    if (current && current.length + 1 + word.length > max) {
      parts.push(current)
      current = word
    } else {
      current = current ? `${current} ${word}` : word
    }
  }
  if (current) parts.push(current)
  return parts
}

export function openReader(page: Page): { reader: Reader; say: string } {
  const pieces = { ...page, parrafos: splitParagraphs(page.parrafos) }
  return { reader: { page: pieces, index: 0 }, say: `${pieces.titulo}. ${pieces.parrafos[0]}` }
}

const SUMMARY_PARAGRAPHS = 3

// CA-12.2: reading commands, one paragraph at a time.
export function readerStep(intent: string, reader: Reader): { reader: Reader; say: string } {
  const { parrafos } = reader.page
  const at = (index: number) => ({ reader: { ...reader, index }, say: parrafos[index] })
  switch (intent) {
    case 'lectura_continuar':
      return reader.index + 1 < parrafos.length ? at(reader.index + 1) : { reader, say: WEB_MESSAGES.endOfPage }
    case 'lectura_anterior':
      return reader.index > 0 ? at(reader.index - 1) : { reader, say: WEB_MESSAGES.firstParagraph }
    case 'lectura_inicio':
      return at(0)
    case 'lectura_resumir': {
      // "Resúmelo" reads the first 3 paragraphs together (with AI in the future, spec 003).
      const last = Math.min(SUMMARY_PARAGRAPHS, parrafos.length) - 1
      return { reader: { ...reader, index: last }, say: parrafos.slice(0, last + 1).join(' ') }
    }
    default:
      return at(reader.index) // lectura_repetir
  }
}

export interface WebContext {
  panel: WebPanel | null
  readerOpen: boolean
  videoPlaying: boolean
}

// The assistant is stateless (RNF-03): phrases whose meaning depends on the screen are resolved here
// (specs/003-busqueda-web/plan.md, section 3).
export function resolveInContext(intent: Intent, ctx: WebContext): Intent {
  const as = (intencion: string): Intent => ({ ...intent, intencion })
  const readingOnly = ctx.readerOpen && ctx.panel === 'web' && !ctx.videoPlaying
  switch (intent.intencion) {
    case 'youtube_reproducir_indice':
      if (ctx.panel === 'web') return as('web_abrir')
      return ctx.panel === 'favoritos' ? as('favorito_abrir') : intent // spec 008, CA-25.5
    case 'video_reanudar':
      return readingOnly ? as('lectura_continuar') : intent
    case 'video_siguiente':
      return readingOnly ? as('lectura_continuar') : intent
    case 'video_anterior':
      return readingOnly ? as('lectura_anterior') : intent
    case 'video_pausar':
    case 'cancelar':
      return readingOnly ? as('lectura_pausar') : intent
    case 'lectura_pausar':
      return !ctx.readerOpen && ctx.videoPlaying ? as('video_pausar') : intent
    default:
      return intent
  }
}
