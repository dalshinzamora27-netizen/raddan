// Orchestrates recognition, wake word, assistant service, commands, YouTube, account and speech.

import { useCallback, useEffect, useRef, useState } from 'react'
import { type Intent, interpret } from '../api/assistant'
import { ApiError, BackendUnavailableError, loadSession, onSessionChange, type Session } from '../api/http'
import { SearchQuotaError, searchVideos, YoutubeUnavailableError } from '../api/media'
import { getSummary, readPage, searchWeb, UnreadablePageError, WebUnavailableError } from '../api/web'
import {
  addFavorite,
  DEFAULT_PREFERENCES,
  deleteFavorite,
  deleteHistory,
  type Favorite,
  getPreferences,
  listFavorites,
  logCommand,
  type Preferences,
  recentCommands,
  savePreferences,
} from '../api/users'
import {
  ACC_MESSAGES,
  activeConfirmation,
  changeTextSize,
  describeFavorites,
  describeHistory,
  favoriteAt,
  favoriteToVideo,
  isAccountIntent,
  NEEDS_SESSION,
  type PendingConfirmation,
} from '../commands/account'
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
import {
  describeResults,
  describeSummary,
  initialWebState,
  isWebIntent,
  openReader,
  readerStep,
  resolveInContext,
  resultAt,
  WEB_MESSAGES,
  type WebPanel,
  type WebState,
} from '../commands/web'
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
const PREFERENCES_TIMEOUT_MS = 2000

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
  const [session, setSession] = useState<Session | null>(loadSession)
  const [preferences, setPreferencesState] = useState<Preferences>(DEFAULT_PREFERENCES)
  const [favorites, setFavoritesState] = useState<Favorite[] | null>(null)
  const [web, setWebState] = useState<WebState>(initialWebState)
  const [panel, setPanelState] = useState<WebPanel | null>(null)

  const handledEarly = useRef(new Set<string>())
  const stableTimer = useRef<number | undefined>(undefined)
  const assistant = useRef<AssistantState>(initialAssistantState)
  const yt = useRef<YoutubeState>(initialYoutubeState)
  const wake = useRef<WakeState>(initialWakeState)
  const prefs = useRef<Preferences>(DEFAULT_PREFERENCES)
  const favs = useRef<Favorite[] | null>(null)
  const webRef = useRef<WebState>(initialWebState)
  const panelRef = useRef<WebPanel | null>(null)
  const pending = useRef<PendingConfirmation | null>(null)
  const speaking = useRef(false)
  const speechEndedAt = useRef(0)
  const respondedAt = useRef<number | null>(null)
  const nextId = useRef(0)
  const recognizer = useRef<VoiceRecognizer | null>(null)
  const pendingSpeech = useRef<string | null>(null)
  const videoBlocked = useRef(false)
  const player = useRef<YouTubeController | null>(null)
  const playerContainer = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const unduckTimer = useRef<number | undefined>(undefined)

  const setYoutube = useCallback((next: YoutubeState) => {
    yt.current = next
    setYoutubeState(next)
  }, [])

  const setFavorites = useCallback((next: Favorite[] | null) => {
    favs.current = next
    setFavoritesState(next)
  }, [])

  const setWeb = useCallback((next: WebState) => {
    webRef.current = next
    setWebState(next)
  }, [])

  // Which list is on screen: it decides what "abre el tercero" means (spec 003, plan §3).
  const setPanel = useCallback((next: WebPanel | null) => {
    panelRef.current = next
    setPanelState(next)
  }, [])

  const addLog = useCallback((who: LogEntry['who'], text: string) => {
    setLog((prev) => [...prev, { id: nextId.current++, who, text }].slice(-MAX_LOG))
  }, [])

  const idleStatus = useCallback((): Status => (assistant.current.paused ? 'paused' : 'listening'), [])

  const openReplyWindow = useCallback(() => {
    wake.current = { awaitingUntil: Date.now() + WAKE_WINDOW_MS }
    setAwaitingCommand(true)
  }, [])

  const say = useCallback(
    async (text: string) => {
      respondedAt.current ??= Date.now()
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
        // CA-02.4: after a question, the user can answer without saying "Raddan".
        if (text.trim().endsWith('?')) openReplyWindow()
      }
    },
    [addLog, idleStatus, openReplyWindow],
  )

  // ---- Preferences (HU-14) -------------------------------------------------------------------

  const applyPreferences = useCallback((next: Preferences) => {
    prefs.current = next
    setPreferencesState(next)
    assistant.current = { ...assistant.current, rate: next.velocidad_voz }
    document.documentElement.style.fontSize = `${next.tamano_texto}px`
    document.documentElement.classList.toggle('alto-contraste', next.alto_contraste)
    if (!player.current?.isPlaying()) {
      yt.current = { ...yt.current, volume: next.volumen_defecto }
      player.current?.setVolume(next.volumen_defecto)
    }
  }, [])

  const updatePreferences = useCallback(
    (next: Preferences) => {
      applyPreferences(next)
      // Guests keep the change on this page only; with a session it is saved in the account.
      if (loadSession()) void savePreferences(next).catch(() => undefined)
    },
    [applyPreferences],
  )

  const loadPreferences = useCallback(async () => {
    if (!loadSession()) {
      applyPreferences(DEFAULT_PREFERENCES)
      return
    }
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), PREFERENCES_TIMEOUT_MS))
    const loaded = await Promise.race([getPreferences().catch(() => null), timeout])
    if (loaded) applyPreferences(loaded)
  }, [applyPreferences])

  // ---- YouTube (spec 002) --------------------------------------------------------------------

  const getPlayer = useCallback((): YouTubeController | null => {
    if (!player.current && playerContainer.current) {
      player.current = new YouTubeController(playerContainer.current, {
        onAutoplayBlocked: () => {
          videoBlocked.current = true
          setNeedsTap(true)
        },
        onEnded: () => undefined,
      })
      player.current.setVolume(prefs.current.volumen_defecto)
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
      setFavorites(null)
      try {
        const results = await searchVideos(String(intent.parametros.tema ?? ''))
        setPanel('youtube')
        await applyYoutube(applySearch(intent, yt.current, results))
      } catch (error) {
        if (error instanceof YoutubeUnavailableError) await say(YT_MESSAGES.unavailable)
        else if (error instanceof SearchQuotaError) await say(YT_MESSAGES.quota)
        else throw error
      }
    },
    [applyYoutube, say, setFavorites, setPanel],
  )

  // ---- Web search and reader mode (spec 003) -------------------------------------------------

  // Web answers can be repeated with "repite" like any other answer.
  const sayAnswer = useCallback(
    async (text: string) => {
      assistant.current = { ...assistant.current, lastResponse: text, unknownStreak: 0 }
      await say(text)
    },
    [say],
  )

  const showWebResults = useCallback(
    async (topic: string, pageNumber: number) => {
      const results = await searchWeb(topic, pageNumber)
      // Asking for more when there are none keeps the current list on screen.
      if (results.length > 0 || pageNumber === 1) {
        setWeb({ query: topic, pageNumber, results, reader: null })
        setPanel('web')
        setFavorites(null)
      }
      await sayAnswer(describeResults(results, pageNumber, topic))
    },
    [sayAnswer, setFavorites, setPanel, setWeb],
  )

  const openPage = useCallback(
    async (url: string) => {
      const page = await readPage(url)
      const opened = openReader(page)
      setWeb({ ...webRef.current, reader: opened.reader })
      setPanel('web')
      setFavorites(null)
      await sayAnswer(opened.say)
    },
    [sayAnswer, setFavorites, setPanel, setWeb],
  )

  const runWeb = useCallback(
    async (intent: Intent) => {
      const name = intent.intencion
      const current = webRef.current
      // Every branch is awaited inside the try: a returned promise that rejects would skip the catch
      // and leave Raddan "thinking" forever (found by the E2E tests).
      const act = async () => {
        switch (name) {
          case 'web_pregunta': {
            const topic = String(intent.parametros.tema ?? '')
            const summary = await getSummary(topic)
            // CA-10.2: without a Wikipedia article, a normal web search.
            return summary ? sayAnswer(describeSummary(summary)) : showWebResults(topic, 1)
          }
          case 'web_buscar':
            return showWebResults(String(intent.parametros.tema ?? ''), 1)
          case 'web_mas_resultados':
            return current.query ? showWebResults(current.query, current.pageNumber + 1) : say(WEB_MESSAGES.noSearch)
          case 'web_abrir': {
            if (current.results.length === 0) return say(WEB_MESSAGES.noSearch)
            const result = resultAt(current.results, Number(intent.parametros.indice))
            if (!result) return say(WEB_MESSAGES.resultOutOfRange(current.results.length))
            return openPage(result.url)
          }
          case 'lectura_volver':
            if (current.results.length === 0) return say(WEB_MESSAGES.noResultsToReturn)
            setWeb({ ...current, reader: null })
            setPanel('web')
            return say(WEB_MESSAGES.backToResults)
          case 'lectura_pausar':
            stopSpeaking()
            return current.reader ? say(WEB_MESSAGES.stopped) : say(WEB_MESSAGES.noPage)
          default: {
            if (!current.reader) return say(WEB_MESSAGES.noPage)
            const step = readerStep(name, current.reader)
            setWeb({ ...current, reader: step.reader })
            setPanel('web')
            return sayAnswer(step.say)
          }
        }
      }
      try {
        await act()
      } catch (error) {
        if (error instanceof UnreadablePageError) return say(WEB_MESSAGES.unreadable)
        if (error instanceof WebUnavailableError) return say(WEB_MESSAGES.unavailable)
        throw error
      }
    },
    [openPage, say, sayAnswer, setPanel, setWeb, showWebResults],
  )

  // ---- Account: favorites, history, preferences, confirmations (spec 004) ----------------------

  const playFavorite = useCallback(
    async (favorite: Favorite) => {
      // CA-15.3: a favorite opens according to its type.
      if (favorite.tipo === 'pagina') {
        try {
          await openPage(favorite.referencia)
        } catch (error) {
          if (error instanceof UnreadablePageError) await say(WEB_MESSAGES.unreadable)
          else throw error
        }
        return
      }
      if (favorite.tipo !== 'video') {
        await say(ACC_MESSAGES.pageNotYet)
        return
      }
      const video = favoriteToVideo(favorite)
      setFavorites(null)
      setPanel('youtube')
      await applyYoutube({
        say: YT_MESSAGES.playing(video.titulo),
        state: { ...yt.current, results: [video], current: 0, theater: false },
        action: { type: 'play', video },
      })
    },
    [applyYoutube, openPage, say, setFavorites, setPanel],
  )

  const askConfirmation = useCallback(
    async (confirmation: PendingConfirmation, question: string) => {
      pending.current = { ...confirmation, expiresAt: Number.POSITIVE_INFINITY }
      await say(question)
      // CA-15.6: the 8 seconds to answer start when Raddan finishes asking.
      if (pending.current) pending.current = { ...pending.current, expiresAt: Date.now() + WAKE_WINDOW_MS }
    },
    [say],
  )

  const resolveConfirmation = useCallback(
    async (yes: boolean) => {
      const confirmation = activeConfirmation(pending.current, Date.now())
      pending.current = null
      if (!confirmation) return say(ACC_MESSAGES.nothingToConfirm)
      if (!yes) return say(ACC_MESSAGES.notDeleted)
      if (confirmation.kind === 'borrar_favorito') {
        await deleteFavorite(confirmation.favorite.id)
        if (favs.current) setFavorites(favs.current.filter((f) => f.id !== confirmation.favorite.id))
        return say(ACC_MESSAGES.deletedFavorite(confirmation.favorite.titulo))
      }
      await deleteHistory()
      return say(ACC_MESSAGES.historyDeleted)
    },
    [say, setFavorites],
  )

  const currentFavorites = useCallback(async (): Promise<Favorite[]> => {
    if (favs.current) return favs.current
    const list = await listFavorites()
    setFavorites(list)
    return list
  }, [setFavorites])

  const runAccount = useCallback(
    async (intent: Intent) => {
      const name = intent.intencion
      if (NEEDS_SESSION.has(name) && !loadSession()) return say(ACC_MESSAGES.noSession)

      // Promises are awaited inside the try, so API errors are always answered by voice.
      try {
        if (name === 'confirmar_si' || name === 'confirmar_no') {
          return await resolveConfirmation(name === 'confirmar_si')
        }
        switch (name) {
          case 'favorito_guardar': {
            // CA-15.1: the open page if the reader is on screen, otherwise the current video.
            const reader = panelRef.current === 'web' ? webRef.current.reader : null
            if (reader) {
              const saved = await addFavorite({ tipo: 'pagina', referencia: reader.page.url, titulo: reader.page.titulo })
              if (favs.current) setFavorites([saved, ...favs.current.filter((f) => f.id !== saved.id)])
              return say(ACC_MESSAGES.saved(saved.titulo))
            }
            const video = yt.current.current !== null ? yt.current.results[yt.current.current] : null
            if (!video) return say(ACC_MESSAGES.nothingToSave)
            const saved = await addFavorite({ tipo: 'video', referencia: video.id, titulo: video.titulo })
            if (favs.current) setFavorites([saved, ...favs.current.filter((f) => f.id !== saved.id)])
            return say(ACC_MESSAGES.saved(saved.titulo))
          }
          case 'favoritos_listar': {
            const list = await listFavorites()
            setFavorites(list)
            setPanel('favoritos') // spec 008, CA-25.5: the favorites take the stage
            return say(describeFavorites(list))
          }
          case 'favorito_abrir':
          case 'favorito_borrar': {
            const list = await currentFavorites()
            if (list.length === 0) return say(ACC_MESSAGES.noFavorites)
            const favorite = favoriteAt(list, Number(intent.parametros.indice))
            if (!favorite) return say(ACC_MESSAGES.favOutOfRange(list.length))
            if (name === 'favorito_abrir') return await playFavorite(favorite)
            return askConfirmation(
              { kind: 'borrar_favorito', favorite, expiresAt: 0 },
              ACC_MESSAGES.confirmDeleteFavorite(favorite.titulo),
            )
          }
          case 'historial_leer':
            return say(describeHistory(await recentCommands(5)))
          case 'historial_borrar':
            return askConfirmation({ kind: 'borrar_historial', expiresAt: 0 }, ACC_MESSAGES.confirmDeleteHistory)
          case 'preferencia_texto': {
            const outcome = changeTextSize(prefs.current, intent.parametros.direccion)
            updatePreferences(outcome.preferences)
            return say(outcome.say)
          }
          case 'preferencia_contraste': {
            const on = intent.parametros.activar !== 'no'
            updatePreferences({ ...prefs.current, alto_contraste: on })
            return say(on ? ACC_MESSAGES.contrastOn : ACC_MESSAGES.contrastOff)
          }
          case 'preferencia_volumen': {
            const value = Number(intent.parametros.valor)
            updatePreferences({ ...prefs.current, volumen_defecto: value })
            return say(ACC_MESSAGES.defaultVolume(value))
          }
        }
      } catch (error) {
        if (error instanceof ApiError) {
          return say(error.status === 401 ? ACC_MESSAGES.noSession : ACC_MESSAGES.error)
        }
        throw error
      }
    },
    [askConfirmation, currentFavorites, playFavorite, resolveConfirmation, say, setFavorites, setPanel, updatePreferences],
  )

  // Spec 008, HU-26: the stage is the only part of the screen that can scroll.
  const scrollStage = useCallback(
    (direction: unknown) => {
      const stage = stageRef.current
      const down = direction !== 'subir'
      if (!stage) return say(down ? MESSAGES.atEnd : MESSAGES.atStart)
      const atEdge = down
        ? stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2
        : stage.scrollTop <= 2
      if (atEdge) return say(down ? MESSAGES.atEnd : MESSAGES.atStart)
      stage.scrollBy({ top: (down ? 1 : -1) * stage.clientHeight * 0.8, behavior: 'smooth' })
      return say(down ? MESSAGES.scrolledDown : MESSAGES.scrolledUp)
    },
    [say],
  )

  // ---- Commands ---------------------------------------------------------------------------------

  const handleCommand = useCallback(
    async (text: string) => {
      window.clearTimeout(unduckTimer.current)
      addLog('usuario', text)
      setStatus('thinking')
      const startedAt = Date.now()
      respondedAt.current = null
      let intentName = 'desconocido'
      let ok = false
      let ignored = false
      try {
        let intent = await interpret(text)
        intentName = intent.intencion
        if (assistant.current.paused && intent.intencion !== 'reanudar_escucha') {
          ignored = true
          setStatus('paused')
          return
        }

        // CA-15.6: "cancela" answers a pending confirmation; any other command drops it.
        const confirming = activeConfirmation(pending.current, Date.now())
        if (confirming && intent.intencion === 'cancelar') intent = { ...intent, intencion: 'confirmar_no' }
        else if (!intent.intencion.startsWith('confirmar_')) pending.current = null

        // Phrases whose meaning depends on what is on screen (spec 003, plan §3).
        intent = resolveInContext(intent, {
          panel: panelRef.current,
          readerOpen: webRef.current.reader !== null,
          videoPlaying: player.current?.isPlaying() ?? false,
        })
        intentName = intent.intencion

        ok = intent.intencion !== 'desconocido'
        if (intent.intencion === 'desplazar') {
          await scrollStage(intent.parametros.direccion)
          return
        }
        if (isAccountIntent(intent.intencion)) {
          await runAccount(intent)
          return
        }
        if (isWebIntent(intent.intencion)) {
          await runWeb(intent)
          return
        }
        if (isYoutubeIntent(intent.intencion)) {
          await runYoutube(intent)
          return
        }
        const before = assistant.current.rate
        const outcome = executeIntent(intent, assistant.current)
        assistant.current = outcome.state
        // CA-14.3: the speech rate is also a saved preference.
        if (outcome.state.rate !== before) updatePreferences({ ...prefs.current, velocidad_voz: outcome.state.rate })
        if (outcome.cancel) stopSpeaking()
        if (outcome.say) await say(outcome.say)
        else setStatus(idleStatus())
      } catch (error) {
        ok = false
        if (error instanceof BackendUnavailableError) await say(MESSAGES.backendDown)
        else throw error
      } finally {
        player.current?.unduck()
        // RF-20: every command is logged with its result and how long the user waited for an answer.
        if (!ignored && loadSession()) {
          logCommand({
            texto_reconocido: text.slice(0, 500),
            intencion: intentName.slice(0, 50),
            exito: ok,
            duracion_ms: Math.max(0, (respondedAt.current ?? Date.now()) - startedAt),
          })
        }
      }
    },
    [addLog, idleStatus, runAccount, runWeb, runYoutube, say, scrollStage, updatePreferences],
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
    // CA-14.2: saved preferences (voice speed, text size...) are applied before the greeting.
    void loadPreferences().finally(() => void say(MESSAGES.greeting))
  }, [handleFinal, handleInterim, loadPreferences, say])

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

  // Lets the companion choose a video or a favorite with the mouse, too.
  const playIndex = useCallback(
    (index: number) => {
      void applyYoutube(
        planYoutube({ intencion: 'youtube_reproducir_indice', parametros: { indice: index + 1 }, confianza: 1 }, yt.current),
      )
    },
    [applyYoutube],
  )

  const openFavorite = useCallback((favorite: Favorite) => void playFavorite(favorite), [playFavorite])

  // The companion can also open a web result with the mouse.
  const openResult = useCallback(
    (index: number) => void runWeb({ intencion: 'web_abrir', parametros: { indice: index + 1 }, confianza: 1 }),
    [runWeb],
  )

  const backToResults = useCallback(
    () => void runWeb({ intencion: 'lectura_volver', parametros: {}, confianza: 1 }),
    [runWeb],
  )

  // Session changes: login from the account screen, logout, or a session that expired (CA-13.3).
  useEffect(
    () =>
      onSessionChange((next, reason) => {
        setSession(next)
        if (reason === 'refresh') return
        setFavorites(null)
        if (reason === 'expired') {
          applyPreferences(DEFAULT_PREFERENCES)
          if (recognizer.current) void say(ACC_MESSAGES.sessionExpired)
        } else if (reason === 'logout') {
          applyPreferences(DEFAULT_PREFERENCES)
        } else if (reason === 'login') {
          void loadPreferences().then(() => {
            if (recognizer.current && next) void say(`Sesión iniciada. Hola, ${next.usuario.nombre}.`)
          })
        }
      }),
    [applyPreferences, loadPreferences, say, setFavorites],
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

  return {
    status,
    log,
    hearing,
    needsTap,
    awaitingCommand,
    youtube,
    session,
    preferences,
    favorites,
    web,
    panel,
    playerContainer,
    stageRef,
    start,
    unlock,
    playIndex,
    openFavorite,
    openResult,
    backToResults,
  }
}
