// Wake word detection (spec 001, HU-02).

export const WAKE_WINDOW_MS = 8000

// "Raddan" as speech recognizers usually transcribe it in Spanish.
const WAKE_PATTERN = /(?:^|[\s,.¡¿])(?:ra+d+[aá]+n|ra\s+d[aá]n|radam)\b[\s,.:;!?¡¿]*/i

export interface WakeState {
  awaitingUntil: number | null
}

export type WakeResult =
  | { kind: 'ignored' }
  | { kind: 'wake-only' }
  | { kind: 'command'; text: string }

export const initialWakeState: WakeState = { awaitingUntil: null }

export function processPhrase(
  phrase: string,
  now: number,
  state: WakeState,
): { result: WakeResult; state: WakeState } {
  const trimmed = phrase.trim()
  const match = WAKE_PATTERN.exec(trimmed)

  if (match) {
    const rest = trimmed.slice(match.index + match[0].length).trim()
    if (rest) {
      return { result: { kind: 'command', text: rest }, state: { awaitingUntil: null } }
    }
    return { result: { kind: 'wake-only' }, state: { awaitingUntil: now + WAKE_WINDOW_MS } }
  }

  const awaiting = state.awaitingUntil !== null && now <= state.awaitingUntil
  if (awaiting && trimmed) {
    return { result: { kind: 'command', text: trimmed }, state: { awaitingUntil: null } }
  }

  return { result: { kind: 'ignored' }, state: { awaitingUntil: awaiting ? state.awaitingUntil : null } }
}

export function containsWakeWord(phrase: string): boolean {
  return WAKE_PATTERN.test(phrase.trim())
}

// "deja de leer" stops reader mode in the middle of a paragraph (spec 003, CA-12.2).
const CANCEL_PATTERN = /^(cancela|cancelar|detente|basta|para|silencio|deja de leer)\b/i

export function isCancelCommand(text: string): boolean {
  return CANCEL_PATTERN.test(text.trim())
}
