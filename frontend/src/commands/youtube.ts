// YouTube command logic (spec 002, HU-06 to HU-09). Pure functions: easy to test.

import type { Intent } from '../api/assistant'

export interface Video {
  id: string
  titulo: string
  canal: string
  miniatura: string
  duracion_segundos: number | null
}

export interface YoutubeState {
  results: Video[]
  current: number | null
  volume: number
  muted: boolean
  theater: boolean
}

export const initialYoutubeState: YoutubeState = {
  results: [],
  current: null,
  volume: 60, // CA-08.4
  muted: false,
  theater: false,
}

export type PlayerAction =
  | { type: 'play'; video: Video }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'volume'; value: number }
  | { type: 'mute'; muted: boolean }
  | { type: 'seek'; seconds: number }
  | { type: 'close' }

export interface YoutubeOutcome {
  say: string
  state: YoutubeState
  action: PlayerAction | null
}

const VOLUME_STEP = 20
const MAX_TITLE_SPOKEN = 80

export const YT_MESSAGES = {
  noResults: (topic: string) => `No encontré videos de ${topic}. Prueba con otras palabras.`,
  playing: (title: string) => `Reproduciendo: ${title}.`,
  outOfRange: (n: number) => `Solo hay ${n} videos. Elige del 1 al ${n}.`,
  noList: "Primero pídeme que busque videos. Por ejemplo: 'Raddan, busca videos de gatos'.",
  noVideo: 'No hay ningún video reproduciéndose.',
  paused: 'Pausado.',
  resumed: 'Continuando.',
  volume: (v: number) => `Volumen al ${v}.`,
  maxVolume: 'El volumen ya está al máximo.',
  minVolume: 'El volumen ya está al mínimo.',
  muted: 'Sonido desactivado.',
  unmuted: 'Sonido activado.',
  forward: (s: number) => `Adelanté ${s} segundos.`,
  backward: (s: number) => `Retrocedí ${s} segundos.`,
  last: 'Ese era el último video de la lista.',
  first: 'Este es el primer video de la lista.',
  theaterOn: "Modo cine activado. Di 'sal de pantalla completa' para volver.",
  theaterOff: 'Salí de pantalla completa.',
  closed: 'Video cerrado. Los resultados siguen en pantalla.',
  info: (v: Video) => `Estás viendo: ${v.titulo}, del canal ${v.canal}.`,
  unavailable: 'YouTube no está disponible ahora, intenta más tarde.',
  quota: 'Llegaste al límite de búsquedas de hoy. Mañana podrás buscar de nuevo.',
} as const

export function isYoutubeIntent(intent: string): boolean {
  return intent.startsWith('youtube_') || intent.startsWith('video_')
}

export function needsSearch(intent: string): boolean {
  return intent === 'youtube_buscar' || intent === 'youtube_reproducir'
}

function spokenTitle(title: string): string {
  return title.length > MAX_TITLE_SPOKEN ? `${title.slice(0, MAX_TITLE_SPOKEN)}…` : title
}

export function describeResults(results: Video[]): string {
  const list = results.map((v, i) => `${i + 1}: ${spokenTitle(v.titulo)}.`).join(' ')
  return `Encontré ${results.length} videos. ${list} ¿Cuál pongo?`
}

function playAt(state: YoutubeState, index: number): YoutubeOutcome {
  const video = state.results[index]
  return {
    say: YT_MESSAGES.playing(spokenTitle(video.titulo)),
    state: { ...state, current: index },
    action: { type: 'play', video },
  }
}

/** youtube_buscar and youtube_reproducir, once the search results arrived (CA-06.1, CA-07.2). */
export function applySearch(intent: Intent, state: YoutubeState, results: Video[]): YoutubeOutcome {
  const topic = String(intent.parametros.tema ?? '')
  if (results.length === 0) {
    return { say: YT_MESSAGES.noResults(topic), state, action: null }
  }
  const withResults: YoutubeState = { ...state, results, current: null, theater: false }
  if (intent.intencion === 'youtube_reproducir') return playAt(withResults, 0)
  return {
    say: describeResults(results),
    state: withResults,
    action: state.current !== null ? { type: 'close' } : null,
  }
}

/** Every YouTube intent that does not need a search (HU-07, HU-08, HU-09). */
export function planYoutube(intent: Intent, state: YoutubeState): YoutubeOutcome {
  const say = (text: string, changes: Partial<YoutubeState> = {}, action: PlayerAction | null = null) => ({
    say: text,
    state: { ...state, ...changes },
    action,
  })

  if (intent.intencion === 'youtube_reproducir_indice') {
    if (state.results.length === 0) return say(YT_MESSAGES.noList)
    const index = Number(intent.parametros.indice) - 1
    if (!(index >= 0 && index < state.results.length)) return say(YT_MESSAGES.outOfRange(state.results.length))
    return playAt(state, index)
  }

  if (state.current === null) return say(YT_MESSAGES.noVideo)
  const video = state.results[state.current]

  switch (intent.intencion) {
    case 'video_pausar':
      return say(YT_MESSAGES.paused, {}, { type: 'pause' })
    case 'video_reanudar':
      return say(YT_MESSAGES.resumed, {}, { type: 'resume' })
    case 'video_volumen_subir': {
      if (state.volume >= 100 && !state.muted) return say(YT_MESSAGES.maxVolume)
      const volume = Math.min(100, state.volume + VOLUME_STEP)
      return say(YT_MESSAGES.volume(volume), { volume, muted: false }, { type: 'volume', value: volume })
    }
    case 'video_volumen_bajar': {
      if (state.volume <= 0) return say(YT_MESSAGES.minVolume)
      const volume = Math.max(0, state.volume - VOLUME_STEP)
      return say(YT_MESSAGES.volume(volume), { volume }, { type: 'volume', value: volume })
    }
    case 'video_silenciar': {
      const muted = !state.muted
      return say(muted ? YT_MESSAGES.muted : YT_MESSAGES.unmuted, { muted }, { type: 'mute', muted })
    }
    case 'video_adelantar': {
      const seconds = Number(intent.parametros.segundos ?? 10)
      return say(YT_MESSAGES.forward(seconds), {}, { type: 'seek', seconds })
    }
    case 'video_retroceder': {
      const seconds = Number(intent.parametros.segundos ?? 10)
      return say(YT_MESSAGES.backward(seconds), {}, { type: 'seek', seconds: -seconds })
    }
    case 'video_siguiente':
      return state.current + 1 < state.results.length ? playAt(state, state.current + 1) : say(YT_MESSAGES.last)
    case 'video_anterior':
      return state.current > 0 ? playAt(state, state.current - 1) : say(YT_MESSAGES.first)
    case 'video_pantalla_completa': {
      const theater = intent.parametros.accion !== 'salir'
      return say(theater ? YT_MESSAGES.theaterOn : YT_MESSAGES.theaterOff, { theater })
    }
    case 'video_cerrar':
      return say(YT_MESSAGES.closed, { current: null, theater: false }, { type: 'close' })
    case 'video_info':
      return say(YT_MESSAGES.info(video))
    default:
      return say(YT_MESSAGES.noVideo)
  }
}
