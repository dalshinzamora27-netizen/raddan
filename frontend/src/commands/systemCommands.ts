// System command executors (spec 001, HU-04 and HU-05). Pure functions: easy to test.

import type { Intent } from '../api/assistant'

export const MIN_RATE = 0.6
export const MAX_RATE = 1.6
const RATE_STEP = 0.2

export interface AssistantState {
  rate: number
  paused: boolean
  lastResponse: string
  unknownStreak: number
}

export const initialAssistantState: AssistantState = {
  rate: 1,
  paused: false,
  lastResponse: '',
  unknownStreak: 0,
}

export interface CommandOutcome {
  say: string | null
  state: AssistantState
  cancel: boolean
}

export const MESSAGES = {
  greeting: 'Hola, soy Raddan. ¿Qué quieres hacer?',
  listening: 'Te escucho.',
  help:
    'Puedo ayudarte con tu voz. Por ahora entiendo: ayuda, repite, más despacio, más rápido, ' +
    'silencio, despierta y cancela. Pronto podré poner videos y buscar en internet.',
  nothingToRepeat: 'Todavía no he dicho nada.',
  slower: 'De acuerdo, hablaré más despacio.',
  faster: 'De acuerdo, hablaré más rápido.',
  slowest: 'Ya estoy hablando lo más despacio que puedo.',
  fastest: 'Ya estoy hablando lo más rápido que puedo.',
  paused: "Dejo de escuchar. Di 'Raddan, despierta' cuando me necesites.",
  resumed: 'Aquí estoy. ¿Qué quieres hacer?',
  cancelled: 'De acuerdo.',
  unknown: "No entendí. Puedes decir 'ayuda' para saber qué puedo hacer.",
  suggestions: "Prueba diciendo: 'Raddan, ayuda', 'Raddan, más despacio' o 'Raddan, repite'.",
  backendDown: 'No puedo conectarme con mi servidor. Intenta de nuevo en un momento.',
} as const

const UNKNOWN_STREAK_LIMIT = 3

function respond(state: AssistantState, say: string, changes: Partial<AssistantState> = {}): CommandOutcome {
  return {
    say,
    state: { ...state, ...changes, lastResponse: say, unknownStreak: 0 },
    cancel: false,
  }
}

function changeRate(state: AssistantState, direction: unknown): CommandOutcome {
  const slower = direction === 'bajar'
  const target = Math.round((state.rate + (slower ? -RATE_STEP : RATE_STEP)) * 10) / 10
  if (target < MIN_RATE) return respond(state, MESSAGES.slowest)
  if (target > MAX_RATE) return respond(state, MESSAGES.fastest)
  return respond(state, slower ? MESSAGES.slower : MESSAGES.faster, { rate: target })
}

export function executeIntent(intent: Intent, state: AssistantState): CommandOutcome {
  // While paused, the only command that works is waking up (HU-04).
  if (state.paused && intent.intencion !== 'reanudar_escucha') {
    return { say: null, state, cancel: false }
  }

  switch (intent.intencion) {
    case 'ayuda':
      return respond(state, MESSAGES.help)
    case 'repetir':
      return respond(state, state.lastResponse || MESSAGES.nothingToRepeat)
    case 'velocidad_voz':
      return changeRate(state, intent.parametros.direccion)
    case 'pausar_escucha':
      return respond(state, MESSAGES.paused, { paused: true })
    case 'reanudar_escucha':
      return respond(state, MESSAGES.resumed, { paused: false })
    case 'cancelar':
      return { ...respond(state, MESSAGES.cancelled), cancel: true }
    default: {
      const streak = state.unknownStreak + 1
      if (streak >= UNKNOWN_STREAK_LIMIT) {
        return respond(state, MESSAGES.suggestions)
      }
      return {
        say: MESSAGES.unknown,
        state: { ...state, lastResponse: MESSAGES.unknown, unknownStreak: streak },
        cancel: false,
      }
    }
  }
}
