// Companion account screen (spec 004, HU-13): sign up, log in, log out.

import { type FormEvent, useState } from 'react'
import { ApiError, BackendUnavailableError, type Session } from '../api/http'
import { login, logout, register } from '../api/users'

type Mode = 'login' | 'register'

function errorMessage(error: unknown, mode: Mode): string {
  if (error instanceof BackendUnavailableError || error instanceof TypeError) {
    return 'No se pudo conectar con el servidor. Intenta de nuevo en un momento.'
  }
  if (error instanceof ApiError) {
    if (error.status === 422) {
      return mode === 'register'
        ? 'Revisa los datos: el correo debe ser válido y la contraseña tener al menos 8 caracteres.'
        : 'Revisa el correo y la contraseña.'
    }
    return error.message
  }
  return 'Ocurrió un error inesperado.'
}

export function AccountView({
  session,
  onClose,
  onShowMetrics,
}: {
  session: Session | null
  onClose: () => void
  onShowMetrics: () => void
}) {
  const [mode, setMode] = useState<Mode>('login')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '')
    const password = String(data.get('password') ?? '')
    setBusy(true)
    setError('')
    try {
      if (mode === 'register') await register(String(data.get('nombre') ?? ''), email, password)
      else await login(email, password)
      onClose()
    } catch (caught) {
      setError(errorMessage(caught, mode))
    } finally {
      setBusy(false)
    }
  }

  if (session) {
    return (
      <main className="screen">
        <section className="card wide" aria-labelledby="account-title">
          <h1 id="account-title">Cuenta</h1>
          <p className="big-text">
            Sesión iniciada como <strong>{session.usuario.nombre}</strong> ({session.usuario.email}).
          </p>
          <p>Raddan guarda en esta cuenta los favoritos, el historial y las preferencias de voz y pantalla.</p>
          <div className="button-row">
            <button type="button" className="primary inline" onClick={onShowMetrics}>
              Ver métricas
            </button>
            <button type="button" className="secondary" onClick={onClose}>
              Volver a Raddan
            </button>
            <button type="button" className="secondary danger" onClick={() => void logout().then(onClose)}>
              Cerrar sesión
            </button>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className="screen">
      <section className="card wide" aria-labelledby="account-title">
        <h1 id="account-title">Cuenta del acompañante</h1>
        <p>
          Crear una cuenta es opcional. Sirve para que Raddan recuerde favoritos, historial y preferencias. Solo
          hay que iniciar sesión una vez en este navegador.
        </p>

        <div className="tabs" role="tablist" aria-label="Elegir acción">
          {(['login', 'register'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mode === tab}
              className={`tab ${mode === tab ? 'is-active' : ''}`}
              onClick={() => {
                setMode(tab)
                setError('')
              }}
            >
              {tab === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
            </button>
          ))}
        </div>

        <form className="form" onSubmit={(event) => void submit(event)} key={mode}>
          {mode === 'register' && (
            <label>
              Nombre de la persona que usará Raddan
              <input name="nombre" required maxLength={100} autoComplete="name" />
            </label>
          )}
          <label>
            Correo
            <input name="email" type="email" required maxLength={254} autoComplete="email" />
          </label>
          <label>
            Contraseña {mode === 'register' && <span className="hint">(mínimo 8 caracteres)</span>}
            <input
              name="password"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              maxLength={128}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            />
          </label>
          <p className="form-error" role="alert">
            {error}
          </p>
          <div className="button-row">
            <button type="submit" className="primary inline" disabled={busy}>
              {busy ? 'Un momento…' : mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
            </button>
            <button type="button" className="secondary" onClick={onClose}>
              Volver a Raddan
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
