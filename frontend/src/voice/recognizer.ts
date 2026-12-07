// Continuous speech recognition with the Web Speech API (spec 001, RF-01).

interface SpeechRecognitionAlternativeLike {
  transcript: string
}
interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}
interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}
interface SpeechRecognitionErrorEventLike {
  error: string
}
interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

function getRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function isRecognitionSupported(): boolean {
  return getRecognitionConstructor() !== undefined
}

export type RecognizerError = 'permission' | 'network' | 'other'

export interface RecognizerHandlers {
  onPhrase: (phrase: string) => void
  onError: (error: RecognizerError) => void
}

export class VoiceRecognizer {
  private recognition: SpeechRecognitionLike | null = null
  private active = false
  private readonly handlers: RecognizerHandlers

  constructor(handlers: RecognizerHandlers) {
    this.handlers = handlers
  }

  start(): void {
    const Recognition = getRecognitionConstructor()
    if (!Recognition || this.active) return

    const recognition = new Recognition()
    recognition.lang = 'es-PE'
    recognition.continuous = true
    recognition.interimResults = false

    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        if (result.isFinal) this.handlers.onPhrase(result[0].transcript)
      }
    }

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        this.active = false
        this.handlers.onError('permission')
      } else if (event.error === 'network') {
        this.handlers.onError('network')
      }
      // 'no-speech' and 'aborted' are normal: recognition restarts in onend.
    }

    // Chrome stops recognition after a while of silence: restart it to keep listening.
    recognition.onend = () => {
      if (this.active) {
        try {
          recognition.start()
        } catch {
          this.handlers.onError('other')
        }
      }
    }

    this.recognition = recognition
    this.active = true
    recognition.start()
  }

  stop(): void {
    this.active = false
    this.recognition?.stop()
    this.recognition = null
  }
}
