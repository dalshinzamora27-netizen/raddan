// Orchestrates recognition, wake word, assistant service, command execution and speech.

import { useCallback, useEffect, useRef, useState } from 'react'
import { BackendUnavailableError, interpret } from '../api/assistant'
import {
  type AssistantState,
  executeIntent,
  initialAssistantState,
  MESSAGES,
} from '../commands/systemCommands'
import { isRecognitionSupported, VoiceRecognizer } from '../voice/recognizer'
import { SpeechBlockedError, speak, stopSpeaking } from '../voice/speaker'
import { initialWakeState, isCancelCommand, processPhrase, type WakeState } from '../voice/wakeWord'

export type Status = 'unsupported' | 'setup' | 'listening' | 'thinking' | 'speaking' | 'paused'

export interface LogEntry {
  id: number
  who: 'usuario' | 'raddan'
  text: string
}

const MAX_LOG = 20
const ECHO_GUARD_MS = 400

async function microphoneAlreadyAllowed(): Promise<boolean> {
  try {
    const result = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    return result.state === 'granted'
  } catch {
    return false
  }
}

export function useRaddan() {
  const [status, setStatus] = useState<Status>(() => (isRecognitionSupported() ? 'setup' : 'unsupported'))
  const [log, setLog] = useState<LogEntry[]>([])
  const [needsTap, setNeedsTap] = useState(false)
  const [awaitingCommand, setAwaitingCommand] = useState(false)

  const assistant = useRef<AssistantState>(initialAssistantState)
  const wake = useRef<WakeState>(initialWakeState)
  const speaking = useRef(false)
  const speechEndedAt = useRef(0)
  const nextId = useRef(0)
  const recognizer = useRef<VoiceRecognizer | null>(null)
  const pendingSpeech = useRef<string | null>(null)

  const addLog = useCallback((who: LogEntry['who'], text: string) => {
    setLog((prev) => [...prev, { id: nextId.current++, who, text }].slice(-MAX_LOG))
  }, [])

  const idleStatus = useCallback((): Status => (assistant.current.paused ? 'paused' : 'listening'), [])

  const say = useCallback(
    async (text: string) => {
      addLog('raddan', text)
      speaking.current = true
      setStatus('speaking')
      try {
        await speak(text, assistant.current.rate)
      } catch (error) {
        if (error instanceof SpeechBlockedError) {
          pendingSpeech.current = text
          setNeedsTap(true)
        }
      } finally {
        speaking.current = false
        speechEndedAt.current = Date.now()
        setStatus(idleStatus())
      }
    },
    [addLog, idleStatus],
  )

  const handleCommand = useCallback(
    async (text: string) => {
      addLog('usuario', text)
      setStatus('thinking')
      try {
        const intent = await interpret(text)
        const outcome = executeIntent(intent, assistant.current)
        assistant.current = outcome.state
        if (outcome.cancel) stopSpeaking()
        if (outcome.say) await say(outcome.say)
        else setStatus(idleStatus())
      } catch (error) {
        if (error instanceof BackendUnavailableError) await say(MESSAGES.backendDown)
        else throw error
      }
    },
    [addLog, idleStatus, say],
  )

  const handlePhrase = useCallback(
    (phrase: string) => {
      const now = Date.now()
      const { result, state } = processPhrase(phrase, now, wake.current)
      wake.current = state
      setAwaitingCommand(state.awaitingUntil !== null)

      // CA-03.3: while Raddan speaks (and right after), only a cancel command gets through.
      const hearingItself = speaking.current || now - speechEndedAt.current < ECHO_GUARD_MS
      if (hearingItself) {
        if (result.kind === 'command' && isCancelCommand(result.text)) {
          stopSpeaking()
          void handleCommand(result.text)
        }
        return
      }

      if (result.kind === 'wake-only' && !assistant.current.paused) void say(MESSAGES.listening)
      if (result.kind === 'command') void handleCommand(result.text)
    },
    [handleCommand, say],
  )

  const start = useCallback(() => {
    if (recognizer.current) return
    recognizer.current = new VoiceRecognizer({
      onPhrase: handlePhrase,
      onError: (error) => {
        if (error === 'permission') {
          recognizer.current = null
          setStatus('setup')
        }
      },
    })
    recognizer.current.start()
    setStatus('listening')
    void say(MESSAGES.greeting)
  }, [handlePhrase, say])

  // Plays the speech that the browser blocked, now that the user tapped once.
  const unlockSpeech = useCallback(() => {
    setNeedsTap(false)
    const text = pendingSpeech.current ?? MESSAGES.greeting
    pendingSpeech.current = null
    setLog((prev) => prev.filter((entry, i) => !(i === prev.length - 1 && entry.text === text)))
    void say(text)
  }, [say])

  // CA-01.1: if the microphone was already allowed, start without any click.
  useEffect(() => {
    if (status !== 'setup') return
    let cancelled = false
    void microphoneAlreadyAllowed().then((allowed) => {
      if (allowed && !cancelled) start()
    })
    return () => {
      cancelled = true
    }
  }, [start, status])

  useEffect(() => () => recognizer.current?.stop(), [])

  return { status, log, needsTap, awaitingCommand, start, unlockSpeech }
}
