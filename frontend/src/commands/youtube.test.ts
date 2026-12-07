import { describe, expect, it } from 'vitest'
import type { Intent } from '../api/assistant'
import {
  applySearch,
  initialYoutubeState,
  isYoutubeIntent,
  planYoutube,
  type Video,
  YT_MESSAGES,
  type YoutubeState,
} from './youtube'

const intent = (intencion: string, parametros: Intent['parametros'] = {}): Intent => ({
  intencion,
  parametros,
  confianza: 1,
})

const videos: Video[] = [1, 2, 3].map((n) => ({
  id: `v${n}`,
  titulo: `Video ${n}`,
  canal: `Canal ${n}`,
  miniatura: '',
  duracion_segundos: 60,
}))

const withList: YoutubeState = { ...initialYoutubeState, results: videos }
const playing: YoutubeState = { ...withList, current: 1 }

describe('search results (HU-06, HU-07)', () => {
  it('CA-06.1: lists the results with their numbers', () => {
    const outcome = applySearch(intent('youtube_buscar', { tema: 'gatos' }), initialYoutubeState, videos)
    expect(outcome.say).toBe('Encontré 3 videos. 1: Video 1. 2: Video 2. 3: Video 3. ¿Cuál pongo?')
    expect(outcome.state.results).toHaveLength(3)
    expect(outcome.action).toBeNull()
  })

  it('CA-06.3: no results', () => {
    const outcome = applySearch(intent('youtube_buscar', { tema: 'xyz' }), initialYoutubeState, [])
    expect(outcome.say).toBe(YT_MESSAGES.noResults('xyz'))
  })

  it('a new search stops the video that was playing', () => {
    const outcome = applySearch(intent('youtube_buscar', { tema: 'perros' }), playing, videos)
    expect(outcome.action).toEqual({ type: 'close' })
    expect(outcome.state.current).toBeNull()
  })

  it('CA-07.2: "pon <tema>" plays the first result directly', () => {
    const outcome = applySearch(intent('youtube_reproducir', { tema: 'jazz' }), initialYoutubeState, videos)
    expect(outcome.action).toEqual({ type: 'play', video: videos[0] })
    expect(outcome.state.current).toBe(0)
  })

  it('CA-07.1: plays the chosen number', () => {
    const outcome = planYoutube(intent('youtube_reproducir_indice', { indice: 2 }), withList)
    expect(outcome.action).toEqual({ type: 'play', video: videos[1] })
    expect(outcome.say).toBe(YT_MESSAGES.playing('Video 2'))
  })

  it('CA-07.3: number out of range', () => {
    const outcome = planYoutube(intent('youtube_reproducir_indice', { indice: 9 }), withList)
    expect(outcome.say).toBe(YT_MESSAGES.outOfRange(3))
    expect(outcome.action).toBeNull()
  })

  it('choosing a number before searching', () => {
    expect(planYoutube(intent('youtube_reproducir_indice', { indice: 1 }), initialYoutubeState).say).toBe(
      YT_MESSAGES.noList,
    )
  })
})

describe('playback controls (HU-08)', () => {
  it('CA-08.3: controls without a video', () => {
    for (const name of ['video_pausar', 'video_volumen_subir', 'video_siguiente', 'video_info']) {
      expect(planYoutube(intent(name), withList).say).toBe(YT_MESSAGES.noVideo)
    }
  })

  it('pause and resume', () => {
    expect(planYoutube(intent('video_pausar'), playing).action).toEqual({ type: 'pause' })
    expect(planYoutube(intent('video_reanudar'), playing).action).toEqual({ type: 'resume' })
  })

  it('CA-08.4: videos start at volume 60', () => {
    expect(initialYoutubeState.volume).toBe(60)
  })

  it('volume goes up and down by 20 within 0 to 100', () => {
    const up = planYoutube(intent('video_volumen_subir'), playing)
    expect(up.state.volume).toBe(80)
    expect(up.action).toEqual({ type: 'volume', value: 80 })
    expect(planYoutube(intent('video_volumen_subir'), { ...playing, volume: 90 }).state.volume).toBe(100)
    expect(planYoutube(intent('video_volumen_subir'), { ...playing, volume: 100 }).say).toBe(YT_MESSAGES.maxVolume)

    const down = planYoutube(intent('video_volumen_bajar'), playing)
    expect(down.state.volume).toBe(40)
    expect(planYoutube(intent('video_volumen_bajar'), { ...playing, volume: 0 }).say).toBe(YT_MESSAGES.minVolume)
  })

  it('mute toggles, and raising the volume unmutes', () => {
    const muted = planYoutube(intent('video_silenciar'), playing)
    expect(muted.state.muted).toBe(true)
    expect(planYoutube(intent('video_silenciar'), muted.state).state.muted).toBe(false)
    expect(planYoutube(intent('video_volumen_subir'), { ...muted.state, volume: 100 }).state.muted).toBe(false)
  })

  it('seek forward and backward', () => {
    expect(planYoutube(intent('video_adelantar', { segundos: 30 }), playing).action).toEqual({
      type: 'seek',
      seconds: 30,
    })
    expect(planYoutube(intent('video_retroceder', { segundos: 10 }), playing).action).toEqual({
      type: 'seek',
      seconds: -10,
    })
  })

  it('next and previous stay within the list', () => {
    expect(planYoutube(intent('video_siguiente'), playing).state.current).toBe(2)
    expect(planYoutube(intent('video_anterior'), playing).state.current).toBe(0)
    expect(planYoutube(intent('video_siguiente'), { ...playing, current: 2 }).say).toBe(YT_MESSAGES.last)
    expect(planYoutube(intent('video_anterior'), { ...playing, current: 0 }).say).toBe(YT_MESSAGES.first)
  })

  it('theater mode on and off', () => {
    const on = planYoutube(intent('video_pantalla_completa', { accion: 'entrar' }), playing)
    expect(on.state.theater).toBe(true)
    const off = planYoutube(intent('video_pantalla_completa', { accion: 'salir' }), on.state)
    expect(off.state.theater).toBe(false)
  })

  it('close keeps the results', () => {
    const outcome = planYoutube(intent('video_cerrar'), { ...playing, theater: true })
    expect(outcome.action).toEqual({ type: 'close' })
    expect(outcome.state).toMatchObject({ current: null, theater: false, results: videos })
  })

  it('CA-09.1: says what is playing', () => {
    expect(planYoutube(intent('video_info'), playing).say).toBe('Estás viendo: Video 2, del canal Canal 2.')
  })
})

describe('isYoutubeIntent', () => {
  it('recognizes YouTube and video intents only', () => {
    expect(isYoutubeIntent('youtube_buscar')).toBe(true)
    expect(isYoutubeIntent('video_pausar')).toBe(true)
    expect(isYoutubeIntent('ayuda')).toBe(false)
  })
})
