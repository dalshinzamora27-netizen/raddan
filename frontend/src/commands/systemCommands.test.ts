import { describe, expect, it } from 'vitest'
import type { Intent } from '../api/assistant'
import { describeDate, describeTime, executeIntent, initialAssistantState, MAX_RATE, MESSAGES, MIN_RATE } from './systemCommands'

const intent = (intencion: string, parametros: Intent['parametros'] = {}): Intent => ({
  intencion,
  parametros,
  confianza: intencion === 'desconocido' ? 0 : 1,
})

describe('executeIntent (HU-04)', () => {
  it('ayuda lists the available commands', () => {
    expect(executeIntent(intent('ayuda'), initialAssistantState).say).toBe(MESSAGES.help)
  })

  it('repetir repeats the last response', () => {
    const state = { ...initialAssistantState, lastResponse: 'Hola' }
    expect(executeIntent(intent('repetir'), state).say).toBe('Hola')
  })

  it('repetir with nothing said yet', () => {
    expect(executeIntent(intent('repetir'), initialAssistantState).say).toBe(MESSAGES.nothingToRepeat)
  })

  it('velocidad_voz lowers and raises the speech rate', () => {
    const slower = executeIntent(intent('velocidad_voz', { direccion: 'bajar' }), initialAssistantState)
    expect(slower.state.rate).toBe(0.8)
    const faster = executeIntent(intent('velocidad_voz', { direccion: 'subir' }), initialAssistantState)
    expect(faster.state.rate).toBe(1.2)
  })

  it('velocidad_voz respects the limits', () => {
    const atMin = { ...initialAssistantState, rate: MIN_RATE }
    expect(executeIntent(intent('velocidad_voz', { direccion: 'bajar' }), atMin).say).toBe(MESSAGES.slowest)
    const atMax = { ...initialAssistantState, rate: MAX_RATE }
    expect(executeIntent(intent('velocidad_voz', { direccion: 'subir' }), atMax).say).toBe(MESSAGES.fastest)
  })

  it('pausar_escucha ignores every command except reanudar_escucha', () => {
    const paused = executeIntent(intent('pausar_escucha'), initialAssistantState).state
    expect(paused.paused).toBe(true)
    expect(executeIntent(intent('ayuda'), paused).say).toBeNull()

    const resumed = executeIntent(intent('reanudar_escucha'), paused)
    expect(resumed.state.paused).toBe(false)
    expect(resumed.say).toBe(MESSAGES.resumed)
  })

  it('cancelar asks to stop speaking', () => {
    expect(executeIntent(intent('cancelar'), initialAssistantState).cancel).toBe(true)
  })
})

describe('hora y fecha (HU-04)', () => {
  const afternoon = new Date(2026, 11, 7, 15, 25)

  it('hora says the current time', () => {
    expect(executeIntent(intent('hora'), initialAssistantState, afternoon).say).toBe(
      'Son las 3 y 25 de la tarde.',
    )
  })

  it('describeTime handles singular hour, exact hour and periods', () => {
    expect(describeTime(new Date(2026, 11, 7, 13, 5))).toBe('Es la 1 y 5 de la tarde.')
    expect(describeTime(new Date(2026, 11, 7, 9, 0))).toBe('Son las 9 de la mañana en punto.')
    expect(describeTime(new Date(2026, 11, 7, 0, 30))).toBe('Son las 12 y 30 de la madrugada.')
    expect(describeTime(new Date(2026, 11, 7, 21, 10))).toBe('Son las 9 y 10 de la noche.')
  })

  it('fecha says the current date', () => {
    expect(executeIntent(intent('fecha'), initialAssistantState, afternoon).say).toBe(
      'Hoy es lunes 7 de diciembre.',
    )
    expect(describeDate(new Date(2026, 0, 1))).toBe('Hoy es jueves 1 de enero.')
  })

  it('hora is ignored while paused', () => {
    const paused = { ...initialAssistantState, paused: true }
    expect(executeIntent(intent('hora'), paused, afternoon).say).toBeNull()
  })
})

describe('unknown commands (HU-05)', () => {
  it('CA-05.1: explains how to get help', () => {
    expect(executeIntent(intent('desconocido'), initialAssistantState).say).toBe(MESSAGES.unknown)
  })

  it('CA-05.2: suggests examples after 3 unknown commands in a row', () => {
    let state = initialAssistantState
    const said: (string | null)[] = []
    for (let i = 0; i < 3; i++) {
      const outcome = executeIntent(intent('desconocido'), state)
      said.push(outcome.say)
      state = outcome.state
    }
    expect(said).toEqual([MESSAGES.unknown, MESSAGES.unknown, MESSAGES.suggestions])
    expect(state.unknownStreak).toBe(0)
  })

  it('a known command resets the unknown streak', () => {
    const state = { ...initialAssistantState, unknownStreak: 2 }
    expect(executeIntent(intent('ayuda'), state).state.unknownStreak).toBe(0)
  })
})
