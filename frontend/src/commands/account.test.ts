import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, type Favorite } from '../api/users'
import {
  ACC_MESSAGES,
  activeConfirmation,
  changeTextSize,
  describeFavorites,
  describeHistory,
  favoriteAt,
  favoriteToVideo,
  isAccountIntent,
  TEXT_SIZE,
} from './account'

const fav = (n: number): Favorite => ({
  id: `f${n}`,
  tipo: 'video',
  referencia: `v${n}`,
  titulo: `Video ${n}`,
  creado_en: '2026-12-07T00:00:00Z',
})

describe('favorites (HU-15)', () => {
  it('CA-15.2: lists favorites with their numbers and asks which one', () => {
    expect(describeFavorites([fav(1), fav(2)])).toBe('Tienes 2 favoritos. 1: Video 1. 2: Video 2. ¿Cuál abro?')
  })

  it('explains how to save the first favorite', () => {
    expect(describeFavorites([])).toBe(ACC_MESSAGES.noFavorites)
  })

  it('reads at most 10 favorites aloud', () => {
    const many = Array.from({ length: 12 }, (_, i) => fav(i + 1))
    const text = describeFavorites(many)
    expect(text).toContain('10: Video 10.')
    expect(text).not.toContain('11: Video 11.')
    expect(text).toContain('Y 2 más en la pantalla.')
  })

  it('CA-15.3: finds a favorite by its spoken number', () => {
    expect(favoriteAt([fav(1), fav(2)], 2)?.id).toBe('f2')
    expect(favoriteAt([fav(1)], 3)).toBeNull()
    expect(favoriteAt([fav(1)], 0)).toBeNull()
  })

  it('turns a video favorite into something the player can play', () => {
    expect(favoriteToVideo(fav(7))).toMatchObject({ id: 'v7', titulo: 'Video 7' })
  })
})

describe('history (HU-16)', () => {
  it('CA-16.1: reads the last commands', () => {
    const text = describeHistory([
      { texto_reconocido: 'busca videos de gatos', intencion: 'youtube_buscar', exito: true, duracion_ms: 1 },
      { texto_reconocido: 'pausa', intencion: 'video_pausar', exito: true, duracion_ms: 1 },
    ])
    expect(text).toBe('Tus últimos comandos fueron: 1: busca videos de gatos. 2: pausa.')
  })

  it('empty history', () => {
    expect(describeHistory([])).toBe(ACC_MESSAGES.emptyHistory)
  })
})

describe('preferences (HU-14)', () => {
  it('CA-14.1: text size goes up and down within its limits', () => {
    const bigger = changeTextSize(DEFAULT_PREFERENCES, 'subir')
    expect(bigger.preferences.tamano_texto).toBe(DEFAULT_PREFERENCES.tamano_texto + TEXT_SIZE.step)
    expect(changeTextSize({ ...DEFAULT_PREFERENCES, tamano_texto: TEXT_SIZE.max }, 'subir').say).toBe(
      ACC_MESSAGES.textMax,
    )
    expect(changeTextSize({ ...DEFAULT_PREFERENCES, tamano_texto: TEXT_SIZE.min }, 'bajar').say).toBe(
      ACC_MESSAGES.textMin,
    )
  })
})

describe('confirmations (RF-22, CA-15.6)', () => {
  it('a pending confirmation expires', () => {
    const pending = { kind: 'borrar_historial' as const, expiresAt: 1000 }
    expect(activeConfirmation(pending, 999)).toBe(pending)
    expect(activeConfirmation(pending, 1001)).toBeNull()
    expect(activeConfirmation(null, 0)).toBeNull()
  })
})

describe('isAccountIntent', () => {
  it('recognizes account intents only', () => {
    expect(isAccountIntent('favorito_guardar')).toBe(true)
    expect(isAccountIntent('confirmar_si')).toBe(true)
    expect(isAccountIntent('youtube_buscar')).toBe(false)
  })
})
