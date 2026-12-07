// Speech synthesis (spec 001, RF-04).

const PREFERRED_LANGS = ['es-PE', 'es-419', 'es-MX', 'es-US', 'es-ES']

export class SpeechBlockedError extends Error {
  constructor() {
    super('Speech synthesis blocked until the user interacts with the page')
    this.name = 'SpeechBlockedError'
  }
}

function pickSpanishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith('es'))
  for (const lang of PREFERRED_LANGS) {
    const sameLang = voices.filter((v) => v.lang === lang)
    const natural = sameLang.find((v) => /natural|online|google/i.test(v.name))
    if (natural ?? sameLang[0]) return natural ?? sameLang[0]
  }
  return voices[0]
}

export function speak(text: string, rate: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis
    synth.cancel()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'es-PE'
    utterance.rate = rate
    const voice = pickSpanishVoice()
    if (voice) utterance.voice = voice

    utterance.onend = () => resolve()
    utterance.onerror = (event) => {
      if (event.error === 'not-allowed') reject(new SpeechBlockedError())
      else resolve() // 'interrupted' and 'canceled' happen when we cancel on purpose
    }
    synth.speak(utterance)
  })
}

export function stopSpeaking(): void {
  window.speechSynthesis.cancel()
}
