import { useState } from 'react'
import type { Session } from './api/http'
import type { Video } from './commands/youtube'
import { AccountView } from './components/AccountView'
import { FavoritesList } from './components/FavoritesList'
import { MetricsView } from './components/MetricsView'
import { VoiceOrb } from './components/VoiceOrb'
import { WebPanel } from './components/WebPanel'
import { type Status, useRaddan } from './hooks/useRaddan'

const STATUS_LABEL: Record<Status, string> = {
  unsupported: 'Navegador no compatible',
  setup: 'Configuración inicial',
  listening: 'Escuchando',
  thinking: 'Pensando…',
  speaking: 'Hablando',
  paused: 'En pausa',
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return 'En vivo'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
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

function Setup({
  onStart,
  onAccount,
  session,
}: {
  onStart: () => void
  onAccount: () => void
  session: Session | null
}) {
  return (
    <main className="screen center">
      <VoiceOrb status="listening" />
      <h1 className="logo">Raddan</h1>
      <p className="tagline">Tu asistente para usar internet solo con la voz.</p>
      <section className="card" aria-labelledby="setup-title">
        <h2 id="setup-title">Para el acompañante</h2>
        <p>
          Presiona <strong>Comenzar</strong> y permite el uso del micrófono. Solo hay que hacerlo una vez:
          después, Raddan empezará a escuchar solo cada vez que se abra esta página.
        </p>
        <p>
          <strong>Recomendación:</strong> usa audífonos o un micrófono de diadema. Así Raddan entiende bien
          aunque haya un video sonando.
        </p>
        <p className="note">
          El reconocimiento de voz lo realiza el navegador, que procesa el audio en los servidores de su
          proveedor. Raddan no guarda grabaciones.
        </p>
        <button type="button" className="primary" onClick={onStart} autoFocus>
          Comenzar
        </button>
        <p className="setup-account">
          {session ? (
            <>
              Sesión iniciada como <strong>{session.usuario.nombre}</strong>.{' '}
            </>
          ) : (
            'Opcional: crea una cuenta para guardar favoritos, historial y preferencias. '
          )}
          <button type="button" className="link" onClick={onAccount}>
            {session ? 'Ver cuenta' : 'Iniciar sesión o crear cuenta'}
          </button>
        </p>
      </section>
    </main>
  )
}

function Results({
  results,
  current,
  onPlay,
}: {
  results: Video[]
  current: number | null
  onPlay: (index: number) => void
}) {
  return (
    <section aria-label="Resultados de YouTube">
      <ol className="results">
        {results.map((video, i) => (
          <li key={video.id}>
            <button
              type="button"
              className={`result ${i === current ? 'is-current' : ''}`}
              onClick={() => onPlay(i)}
              aria-current={i === current ? 'true' : undefined}
            >
              <span className="result-number" aria-hidden="true">
                {i + 1}
              </span>
              <img src={video.miniatura} alt="" loading="lazy" />
              <span className="result-title">{video.titulo}</span>
              <span className="result-meta">
                {video.canal} · {formatDuration(video.duracion_segundos)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

type View = 'raddan' | 'cuenta' | 'metricas'

export default function App() {
  const {
    status,
    log,
    hearing,
    needsTap,
    awaitingCommand,
    youtube,
    session,
    favorites,
    web,
    panel,
    playerContainer,
    start,
    unlock,
    playIndex,
    openFavorite,
    openResult,
    backToResults,
  } = useRaddan()
  const [view, setView] = useState<View>('raddan')

  if (status === 'unsupported') return <Unsupported />
  if (view === 'cuenta') {
    return <AccountView session={session} onClose={() => setView('raddan')} onShowMetrics={() => setView('metricas')} />
  }
  if (view === 'metricas' && session) return <MetricsView onClose={() => setView('cuenta')} />
  if (status === 'setup') return <Setup onStart={start} onAccount={() => setView('cuenta')} session={session} />

  const lastUser = [...log].reverse().find((e) => e.who === 'usuario')
  const lastRaddan = [...log].reverse().find((e) => e.who === 'raddan')
  const hasVideo = youtube.current !== null
  // Nothing else on screen: the big orb takes the stage.
  const isHome = !hasVideo && panel !== 'web' && youtube.results.length === 0
  const statusText = awaitingCommand && status === 'listening' ? 'Te escucho…' : STATUS_LABEL[status]

  return (
    <main className="screen">
      {needsTap && (
        <button type="button" className="unlock" onClick={unlock} autoFocus>
          Toca la pantalla una vez para activar la voz y el video de Raddan
        </button>
      )}

      <header className={`topbar ${youtube.theater ? 'over-theater' : ''}`}>
        <h1 className="logo small">Raddan</h1>
        <div className={`status status-${status}`} role="status" aria-live="polite">
          <VoiceOrb status={status} size="small" />
          {statusText}
        </div>
        <button type="button" className="secondary account-button" onClick={() => setView('cuenta')}>
          {session ? session.usuario.nombre : 'Cuenta'}
        </button>
      </header>

      {isHome && (
        <div className="hero">
          <VoiceOrb status={status} />
        </div>
      )}

      <section className={`exchange ${youtube.theater ? 'over-theater' : ''}`} aria-live="polite">
        <p className={`heard ${hearing ? 'is-live' : ''}`}>
          <span className="label">{hearing ? 'Oyendo…' : 'Escuché'}</span>
          {hearing ? `“${hearing}”` : lastUser ? `“${lastUser.text}”` : '…'}
        </p>
        <p className="reply">
          <span className="label">Raddan</span>
          {lastRaddan?.text ?? '…'}
        </p>
      </section>

      <section
        className={`player ${hasVideo ? '' : 'is-idle'} ${youtube.theater ? 'is-theater' : ''}`}
        aria-label="Reproductor de video"
      >
        <div ref={playerContainer} className="player-frame" />
      </section>

      {panel === 'web' && <WebPanel state={web} onOpen={openResult} onBack={backToResults} />}

      {panel !== 'web' && youtube.results.length > 0 && (
        <Results results={youtube.results} current={youtube.current} onPlay={playIndex} />
      )}

      {session && favorites && <FavoritesList favorites={favorites} onOpen={openFavorite} />}

      <section className="hints" aria-label="Ejemplos de comandos">
        <p>
          Di <strong>“Raddan”</strong> y luego tu pedido. Por ejemplo:
        </p>
        <ul>
          <li>“Raddan, busca videos de cocina peruana”</li>
          <li>“Raddan, pon el segundo”</li>
          <li>“Raddan, pausa”</li>
          <li>“Raddan, ¿qué es la fotosíntesis?”</li>
          <li>“Raddan, busca en internet horarios de buses a Lima”</li>
          <li>“Raddan, sube el volumen”</li>
          <li>“Raddan, pantalla completa”</li>
          <li>“Raddan, ayuda”</li>
          {session && (
            <>
              <li>“Raddan, guarda en favoritos”</li>
              <li>“Raddan, mis favoritos”</li>
              <li>“Raddan, ¿qué hice hoy?”</li>
              <li>“Raddan, letra más grande”</li>
            </>
          )}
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
