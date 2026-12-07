import { type Status, useRaddan } from './hooks/useRaddan'

const STATUS_LABEL: Record<Status, string> = {
  unsupported: 'Navegador no compatible',
  setup: 'Configuración inicial',
  listening: 'Escuchando',
  thinking: 'Pensando…',
  speaking: 'Hablando',
  paused: 'En pausa',
}

function Unsupported() {
  return (
    <main className="screen center">
      <h1 className="logo">Raddan</h1>
      <p className="big">
        Este navegador no puede reconocer la voz. Abre Raddan en <strong>Google Chrome</strong> o{' '}
        <strong>Microsoft Edge</strong>.
      </p>
    </main>
  )
}

function Setup({ onStart }: { onStart: () => void }) {
  return (
    <main className="screen center">
      <h1 className="logo">Raddan</h1>
      <p className="tagline">Tu asistente para usar internet solo con la voz.</p>
      <section className="card" aria-labelledby="setup-title">
        <h2 id="setup-title">Para el acompañante</h2>
        <p>
          Presiona <strong>Comenzar</strong> y permite el uso del micrófono. Solo hay que hacerlo una vez:
          después, Raddan empezará a escuchar solo cada vez que se abra esta página.
        </p>
        <p className="note">
          El reconocimiento de voz lo realiza el navegador, que procesa el audio en los servidores de su
          proveedor. Raddan no guarda grabaciones.
        </p>
        <button type="button" className="primary" onClick={onStart} autoFocus>
          Comenzar
        </button>
      </section>
    </main>
  )
}

export default function App() {
  const { status, log, needsTap, awaitingCommand, start, unlockSpeech } = useRaddan()

  if (status === 'unsupported') return <Unsupported />
  if (status === 'setup') return <Setup onStart={start} />

  const lastUser = [...log].reverse().find((e) => e.who === 'usuario')
  const lastRaddan = [...log].reverse().find((e) => e.who === 'raddan')

  return (
    <main className="screen">
      {needsTap && (
        <button type="button" className="unlock" onClick={unlockSpeech} autoFocus>
          Toca la pantalla una vez para activar la voz de Raddan
        </button>
      )}

      <header className="topbar">
        <h1 className="logo small">Raddan</h1>
        <div className={`status status-${status}`} role="status" aria-live="polite">
          <span className="dot" aria-hidden="true" />
          {awaitingCommand && status === 'listening' ? 'Te escucho…' : STATUS_LABEL[status]}
        </div>
      </header>

      <section className="exchange" aria-live="polite">
        <p className="heard">
          <span className="label">Escuché</span>
          {lastUser ? `“${lastUser.text}”` : '…'}
        </p>
        <p className="reply">
          <span className="label">Raddan</span>
          {lastRaddan?.text ?? '…'}
        </p>
      </section>

      <section className="hints" aria-label="Ejemplos de comandos">
        <p>Di <strong>“Raddan”</strong> y luego tu pedido. Por ejemplo:</p>
        <ul>
          <li>“Raddan, ayuda”</li>
          <li>“Raddan, más despacio”</li>
          <li>“Raddan, repite”</li>
          <li>“Raddan, silencio”</li>
        </ul>
      </section>

      <details className="history">
        <summary>Historial de la conversación</summary>
        <ol>
          {log.map((entry) => (
            <li key={entry.id} className={entry.who}>
              <strong>{entry.who === 'usuario' ? 'Tú' : 'Raddan'}:</strong> {entry.text}
            </li>
          ))}
        </ol>
      </details>
    </main>
  )
}
