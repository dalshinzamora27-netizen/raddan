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

const MAX_CHUNK_CHARS = 200

// Chrome's online voices stop after about 15 seconds of continuous speech, which cuts long paragraphs
// (reader mode, spec 003). Speaking sentence-sized chunks one after another avoids it.
export function splitForSpeech(text: string, max = MAX_CHUNK_CHARS): string[] {
  // A sentence ends at . ! ? or … followed by a space: "buses.example" or "3.5" are not cut.
  const sentences = text.split(/(?<=[.!?…])\s+/)
  const pieces: string[] = []
  for (const raw of sentences) {
    let sentence = raw.trim()
    while (sentence.length > max) {
      // A very long sentence is cut at the last comma or space before the limit.
      const cut = Math.max(sentence.lastIndexOf(',', max), sentence.lastIndexOf(' ', max))
      const at = cut > max / 2 ? cut + 1 : max
      pieces.push(sentence.slice(0, at).trim())
      sentence = sentence.slice(at).trim()
    }
    if (sentence) pieces.push(sentence)
  }
  const chunks: string[] = []
  for (const piece of pieces) {
    const last = chunks.length - 1
    if (last >= 0 && chunks[last].length + piece.length + 1 <= max) chunks[last] += ` ${piece}`
    else chunks.push(piece)
  }
  return chunks.length ? chunks : [text]
}

export function speak(text: string, rate: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const synth = window.speechSynthesis
    synth.cancel()

    const voice = pickSpanishVoice()
    const chunks = splitForSpeech(text)
    chunks.forEach((chunk, i) => {
      const utterance = new SpeechSynthesisUtterance(chunk)
      utterance.lang = 'es-PE'
      utterance.rate = rate
      if (voice) utterance.voice = voice
      if (i === chunks.length - 1) utterance.onend = () => resolve()
      utterance.onerror = (event) => {
        if (event.error === 'not-allowed') reject(new SpeechBlockedError())
        else resolve() // 'interrupted' and 'canceled' happen when we cancel on purpose
      }
      synth.speak(utterance)
    })
  })
}

export function stopSpeaking(): void {
  window.speechSynthesis.cancel()
}
