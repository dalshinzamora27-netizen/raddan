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
    'Puedo poner videos, por ejemplo: busca videos de cocina peruana. Puedo responder preguntas, como: ' +
    'qué es la fotosíntesis. Puedo buscar en internet y leerte páginas. También entiendo: repite, ' +
    'más despacio, silencio, cancela, qué hora es, qué día es hoy, y baja o sube para mover la pantalla.',
  scrolledDown: 'Bajé.',
  scrolledUp: 'Subí.',
  atEnd: 'Ya estás al final.',
  atStart: 'Ya estás al inicio.',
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

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

// "Son las 3 y 25 de la tarde" (spec 001, HU-04, intención `hora`).
export function describeTime(now: Date): string {
  const hours = now.getHours()
  const minutes = now.getMinutes()
  const hour12 = hours % 12 === 0 ? 12 : hours % 12
  const period =
    hours < 6 ? 'de la madrugada' : hours < 12 ? 'de la mañana' : hours < 19 ? 'de la tarde' : 'de la noche'
  const prefix = hour12 === 1 ? 'Es la 1' : `Son las ${hour12}`
  return minutes === 0 ? `${prefix} ${period} en punto.` : `${prefix} y ${minutes} ${period}.`
}

// "Hoy es lunes 7 de diciembre" (spec 001, HU-04, intención `fecha`).
export function describeDate(now: Date): string {
  return `Hoy es ${WEEKDAYS[now.getDay()]} ${now.getDate()} de ${MONTHS[now.getMonth()]}.`
}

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

export function executeIntent(
  intent: Intent,
  state: AssistantState,
  now: Date = new Date(),
): CommandOutcome {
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
    case 'hora':
      return respond(state, describeTime(now))
    case 'fecha':
      return respond(state, describeDate(now))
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
