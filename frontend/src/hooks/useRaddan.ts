// Orchestrates recognition, wake word, assistant service, command execution, YouTube and speech.

import { useCallback, useEffect, useRef, useState } from 'react'
import { BackendUnavailableError, type Intent, interpret } from '../api/assistant'
import { SearchQuotaError, searchVideos, YoutubeUnavailableError } from '../api/media'
import {
  type AssistantState,
  executeIntent,
  initialAssistantState,
  MESSAGES,
} from '../commands/systemCommands'
import {
  applySearch,
  initialYoutubeState,
  isYoutubeIntent,
  needsSearch,
  type PlayerAction,
  planYoutube,
  type YoutubeOutcome,
  type YoutubeState,
  YT_MESSAGES,
} from '../commands/youtube'
import { isRecognitionSupported, VoiceRecognizer } from '../voice/recognizer'
import { SpeechBlockedError, speak, stopSpeaking } from '../voice/speaker'
import {
  containsWakeWord,
  initialWakeState,
  isCancelCommand,
  processPhrase,
  WAKE_WINDOW_MS,
  type WakeState,
} from '../voice/wakeWord'
import { YouTubeController } from '../youtube/player'

export type Status = 'unsupported' | 'setup' | 'listening' | 'thinking' | 'speaking' | 'paused'

export interface LogEntry {
  id: number
  who: 'usuario' | 'raddan'
  text: string
}

const MAX_LOG = 20
const ECHO_GUARD_MS = 400
// With a video playing there is never silence, so the browser may never close the phrase.
// If what follows "Raddan" stops changing for this long, the command is taken as finished.
const STABLE_COMMAND_MS = 1200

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
  const [youtube, setYoutubeState] = useState<YoutubeState>(initialYoutubeState)
  const [hearing, setHearing] = useState('')
  const handledEarly = useRef(new Set<string>())
  const stableTimer = useRef<number | undefined>(undefined)

  const assistant = useRef<AssistantState>(initialAssistantState)
  const yt = useRef<YoutubeState>(initialYoutubeState)
  const wake = useRef<WakeState>(initialWakeState)
  const speaking = useRef(false)
  const speechEndedAt = useRef(0)
  const nextId = useRef(0)
  const recognizer = useRef<VoiceRecognizer | null>(null)
  const pendingSpeech = useRef<string | null>(null)
  const videoBlocked = useRef(false)
  const player = useRef<YouTubeController | null>(null)
  const playerContainer = useRef<HTMLDivElement | null>(null)
  const unduckTimer = useRef<number | undefined>(undefined)

  const setYoutube = useCallback((next: YoutubeState) => {
    yt.current = next
    setYoutubeState(next)
  }, [])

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

  const getPlayer = useCallback((): YouTubeController | null => {
    if (!player.current && playerContainer.current) {
      player.current = new YouTubeController(playerContainer.current, {
        onAutoplayBlocked: () => {
          videoBlocked.current = true
          setNeedsTap(true)
        },
        onEnded: () => undefined,
      })
    }
    return player.current
  }, [])

  const runAction = useCallback(
    (action: PlayerAction) => {
      const controller = getPlayer()
      if (!controller) return
      switch (action.type) {
        case 'play':
          void controller.play(action.video.id)
          break
        case 'pause':
          controller.pause()
          break
        case 'resume':
          controller.resume()
          break
        case 'volume':
          controller.setVolume(action.value)
          break
        case 'mute':
          controller.setMuted(action.muted)
          break
        case 'seek':
          controller.seek(action.seconds)
          break
        case 'close':
          controller.close()
          break
      }
    },
    [getPlayer],
  )

  const applyYoutube = useCallback(
    async (outcome: YoutubeOutcome) => {
      setYoutube(outcome.state)
      assistant.current = { ...assistant.current, lastResponse: outcome.say, unknownStreak: 0 }
      // Starting playback waits for Raddan to finish talking; everything else happens right away.
      const startsSound = outcome.action?.type === 'play' || outcome.action?.type === 'resume'
      if (outcome.action && !startsSound) runAction(outcome.action)
      await say(outcome.say)
      if (outcome.action && startsSound) runAction(outcome.action)
    },
    [runAction, say, setYoutube],
  )

  const runYoutube = useCallback(
    async (intent: Intent) => {
      // CA-08.5: start from the player's real volume, which may have been changed with the mouse.
      if (player.current) {
        yt.current = { ...yt.current, volume: player.current.userVolume(), muted: player.current.isMuted() }
      }
      if (!needsSearch(intent.intencion)) {
        await applyYoutube(planYoutube(intent, yt.current))
        return
      }
      try {
        const results = await searchVideos(String(intent.parametros.tema ?? ''))
        await applyYoutube(applySearch(intent, yt.current, results))
      } catch (error) {
        if (error instanceof YoutubeUnavailableError) await say(YT_MESSAGES.unavailable)
        else if (error instanceof SearchQuotaError) await say(YT_MESSAGES.quota)
        else throw error
      }
    },
    [applyYoutube, say],
  )

  const handleCommand = useCallback(
    async (text: string) => {
      window.clearTimeout(unduckTimer.current)
      addLog('usuario', text)
      setStatus('thinking')
      try {
        const intent = await interpret(text)
        if (assistant.current.paused && intent.intencion !== 'reanudar_escucha') {
          setStatus('paused')
          return
        }
        if (isYoutubeIntent(intent.intencion)) {
          await runYoutube(intent)
          return
        }
        const outcome = executeIntent(intent, assistant.current)
        assistant.current = outcome.state
        if (outcome.cancel) stopSpeaking()
        if (outcome.say) await say(outcome.say)
        else setStatus(idleStatus())
      } catch (error) {
        if (error instanceof BackendUnavailableError) await say(MESSAGES.backendDown)
        else throw error
      } finally {
        player.current?.unduck()
      }
    },
    [addLog, idleStatus, runYoutube, say],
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

      if (result.kind === 'ignored') return
      // CA-08.2: lower the video while the user talks to Raddan.
      player.current?.duck()

      if (result.kind === 'wake-only') {
        window.clearTimeout(unduckTimer.current)
        unduckTimer.current = window.setTimeout(() => player.current?.unduck(), WAKE_WINDOW_MS)
        if (!assistant.current.paused) void say(MESSAGES.listening)
        return
      }
      void handleCommand(result.text)
    },
    [handleCommand, say],
  )

  // CA-08.2: lower the video as soon as "Raddan" is heard, while the user is still talking.
  const handleInterim = useCallback(
    (text: string, key: string) => {
      if (speaking.current) return
      setHearing(text)
      const addressed = containsWakeWord(text) || wake.current.awaitingUntil !== null
      if (!addressed) return
      player.current?.duck()

      window.clearTimeout(stableTimer.current)
      if (!player.current?.isPlaying()) return
      stableTimer.current = window.setTimeout(() => {
        if (handledEarly.current.has(key)) return
        handledEarly.current.add(key)
        setHearing('')
        handlePhrase(text)
      }, STABLE_COMMAND_MS)
    },
    [handlePhrase],
  )

  const handleFinal = useCallback(
    (text: string, key: string) => {
      window.clearTimeout(stableTimer.current)
      setHearing('')
      if (handledEarly.current.delete(key)) return // already executed from the interim text
      handlePhrase(text)
    },
    [handlePhrase],
  )

  const start = useCallback(() => {
    if (recognizer.current) return
    recognizer.current = new VoiceRecognizer({
      onPhrase: handleFinal,
      onInterim: handleInterim,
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
  }, [handleFinal, handleInterim, say])

  // Runs inside a click, so the browser lets speech and video play (spec 001 §8, spec 002 §6).
  const unlock = useCallback(() => {
    setNeedsTap(false)
    if (videoBlocked.current) {
      videoBlocked.current = false
      player.current?.resume()
    }
    const text = pendingSpeech.current
    pendingSpeech.current = null
    if (text) {
      setLog((prev) => prev.filter((entry, i) => !(i === prev.length - 1 && entry.text === text)))
      void say(text)
    }
  }, [say])

  // Lets the companion choose a video with the mouse, too.
  const playIndex = useCallback(
    (index: number) => {
      void applyYoutube(
        planYoutube({ intencion: 'youtube_reproducir_indice', parametros: { indice: index + 1 }, confianza: 1 }, yt.current),
      )
    },
    [applyYoutube],
  )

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

  useEffect(
    () => () => {
      recognizer.current?.stop()
      player.current?.destroy()
    },
    [],
  )

  return { status, log, hearing, needsTap, awaitingCommand, youtube, playerContainer, start, unlock, playIndex }
}
