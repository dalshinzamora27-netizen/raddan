import { type CSSProperties, useState } from 'react'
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
  // Spec 008, plan §4: two columns, so the whole setup fits in one screen.
  return (
    <main className="screen setup">
      <div className="setup-brand">
        <VoiceOrb status="listening" />
        <h1 className="logo">Raddan</h1>
        <p className="tagline">Tu asistente para usar internet solo con la voz.</p>
      </div>
      <section className="card" aria-labelledby="setup-title">
        <h2 id="setup-title">Para el acompañante</h2>
        <p>
          Presiona <strong>Comenzar</strong> y permite el uso del micrófono. Solo hay que hacerlo una vez:
          después, Raddan empezará a escuchar solo cada vez que se abra esta página.
        </p>
        <p>
          <strong>Recomendación:</strong> usa audífonos o un micrófono de diadema, para que Raddan entienda
          bien aunque haya un video sonando.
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
  compact = false,
}: {
  results: Video[]
  current: number | null
  onPlay: (index: number) => void
  compact?: boolean
}) {
  return (
    <section aria-label="Resultados de YouTube" className={compact ? 'side-list' : undefined}>
      <ol className={`results ${compact ? 'compact' : ''}`}>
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

// Waiting view: the orb and four examples; the rest is asked by voice (spec 008, CA-25.6).
const HINTS = [
  '“Raddan, busca videos de cocina peruana”',
  '“Raddan, ¿qué es la fotosíntesis?”',
  '“Raddan, busca en internet buses a Lima”',
  '“Raddan, ayuda”',
]

/**
 * Waiting view (spec 008, CA-25.6 v1.1): the examples enter orbiting the orb in 3D and stop, so they can be
 * read; only the decorative moons keep moving. index.css falls back to a flat list (CA-25.9).
 */
function Home({ status }: { status: Status }) {
  return (
    <section className="home" aria-label="Ejemplos de comandos">
      <p className="home-intro">
        Di <strong>“Raddan”</strong> y luego tu pedido. Por ejemplo:
      </p>
      <div className="orbit-scene">
        <div className="orbit-plane orbit-decor" aria-hidden="true">
          <span className="orbit-ring orbit-ring-inner" />
          <span className="orbit-ring orbit-ring-outer" />
          <span className="orbit-moons">
            <span className="moon moon-1" />
            <span className="moon moon-2" />
            <span className="moon moon-3" />
          </span>
        </div>
        <div className="orbit-center">
          <div className={`hud hud-${status}`} aria-hidden="true">
            <span className="hud-gyro hud-gyro-1" />
            <span className="hud-gyro hud-gyro-2" />
            <span className="hud-ring hud-ticks" />
            <span className="hud-ring hud-segments" />
            <span className="hud-ring hud-arc" />
            <span className="hud-ring hud-inner" />
          </div>
          <VoiceOrb status={status} />
        </div>
        <ul className="hints orbit-plane orbit-hints">
          {HINTS.map((hint, i) => (
            <li key={hint} style={{ '--a': `${i * 90}deg` } as CSSProperties}>
              <span>{hint}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

// What the stage shows, by priority (spec 008, CA-25.2).
type StageView = 'web' | 'favoritos' | 'video' | 'videos' | 'home'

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
    stageRef,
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
  const hasWeb = web.reader !== null || web.results.length > 0
  const stageView: StageView =
    panel === 'web' && hasWeb
      ? 'web'
      : panel === 'favoritos' && session && favorites
        ? 'favoritos'
        : hasVideo
          ? 'video'
          : youtube.results.length > 0
            ? 'videos'
            : 'home'
  const statusText = awaitingCommand && status === 'listening' ? 'Te escucho…' : STATUS_LABEL[status]

  // Spec 008: top bar, stage and exchange fill the window exactly; only the stage can scroll.
  return (
    <main className="screen app">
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

      <div ref={stageRef} className={`stage stage-${stageView} ${hasVideo ? 'has-video' : ''}`}>
        {/* Always the first child, so React never remounts the YouTube player. */}
        <section
          className={`player ${hasVideo ? '' : 'is-idle'} ${youtube.theater ? 'is-theater' : ''}`}
          aria-label="Reproductor de video"
        >
          <div ref={playerContainer} className="player-frame" />
        </section>

        {stageView === 'web' && <WebPanel state={web} onOpen={openResult} onBack={backToResults} />}
        {stageView === 'favoritos' && favorites && <FavoritesList favorites={favorites} onOpen={openFavorite} />}
        {stageView === 'video' && youtube.results.length > 0 && (
          <Results results={youtube.results} current={youtube.current} onPlay={playIndex} compact />
        )}
        {stageView === 'videos' && <Results results={youtube.results} current={youtube.current} onPlay={playIndex} />}
        {stageView === 'home' && <Home status={status} />}
      </div>

      <section className={`exchange ${youtube.theater ? 'over-theater' : ''}`} aria-live="polite">
        <p className={`heard ${hearing ? 'is-live' : ''}`}>
          <span className="clamp">
            <span className="label">{hearing ? 'Oyendo…' : 'Escuché'}</span>
            {hearing ? `“${hearing}”` : lastUser ? `“${lastUser.text}”` : '…'}
          </span>
        </p>
        <p className="reply">
          <span className="clamp">
            <span className="label">Raddan</span>
            {lastRaddan?.text ?? '…'}
          </span>
        </p>
      </section>
    </main>
  )
}
