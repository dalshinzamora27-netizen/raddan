// Accessibility metrics screen (spec 004, HU-17), with the targets from spec 001, section 7.

import { useEffect, useState } from 'react'
import { downloadMetricsCsv, getMetrics, type Metrics } from '../api/users'

const RANGES = [7, 30, 90] as const
const SUCCESS_TARGET = 0.85
const MEDIAN_TARGET_MS = 2000

const INTENT_LABELS: Record<string, string> = {
  youtube_buscar: 'Buscar videos',
  youtube_reproducir: 'Reproducir un tema',
  youtube_reproducir_indice: 'Elegir video',
  video_pausar: 'Pausar',
  video_reanudar: 'Continuar',
  video_volumen_subir: 'Subir volumen',
  video_volumen_bajar: 'Bajar volumen',
  video_silenciar: 'Silenciar',
  video_adelantar: 'Adelantar',
  video_retroceder: 'Retroceder',
  video_siguiente: 'Siguiente video',
  video_anterior: 'Video anterior',
  video_pantalla_completa: 'Pantalla completa',
  video_cerrar: 'Cerrar video',
  video_info: 'Qué estoy viendo',
  ayuda: 'Ayuda',
  repetir: 'Repetir',
  velocidad_voz: 'Velocidad de voz',
  pausar_escucha: 'Pausar escucha',
  reanudar_escucha: 'Reanudar escucha',
  cancelar: 'Cancelar',
  desconocido: 'No entendido',
  favorito_guardar: 'Guardar favorito',
  favoritos_listar: 'Ver favoritos',
  favorito_abrir: 'Abrir favorito',
  favorito_borrar: 'Borrar favorito',
  historial_leer: 'Leer historial',
  historial_borrar: 'Borrar historial',
  preferencia_texto: 'Tamaño de letra',
  preferencia_contraste: 'Alto contraste',
  preferencia_volumen: 'Volumen por defecto',
  confirmar_si: 'Confirmar',
  confirmar_no: 'Rechazar',
}

const integer = new Intl.NumberFormat('es-PE')
const percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 })
const seconds = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 })

function label(intent: string): string {
  return INTENT_LABELS[intent] ?? intent
}

function Target({ met, text }: { met: boolean | null; text: string }) {
  if (met === null) return <p className="tile-status">Sin datos todavía</p>
  return (
    <p className={`tile-status ${met ? 'is-good' : 'is-warning'}`}>
      <span aria-hidden="true">{met ? '✓' : '⚠'}</span> {met ? 'Cumple la meta' : 'Por debajo de la meta'} ({text})
    </p>
  )
}

function TopIntents({ metrics }: { metrics: Metrics }) {
  const rows = metrics.intenciones_frecuentes
  if (rows.length === 0) return null
  const max = Math.max(...rows.map((r) => r.total))
  return (
    <section className="card wide" aria-labelledby="top-title">
      <h2 id="top-title">Comandos más usados</h2>
      <ol className="bars">
        {rows.map((row) => {
          const share = row.total / metrics.total_comandos
          const description = `${label(row.intencion)}: ${integer.format(row.total)} comandos, ${percent.format(share)} del total`
          return (
            <li key={row.intencion} className="bar-row" tabIndex={0} aria-label={description}>
              <span className="bar-label">{label(row.intencion)}</span>
              <span className="bar-track" aria-hidden="true">
                <span className="bar" style={{ width: `${(row.total / max) * 100}%` }} />
                <span className="bar-value">{integer.format(row.total)}</span>
              </span>
              <span className="bar-tooltip" role="tooltip">
                <strong>{label(row.intencion)}</strong>
                <br />
                {integer.format(row.total)} comandos · {percent.format(share)} del total
              </span>
            </li>
          )
        })}
      </ol>
      <details className="table-view">
        <summary>Ver como tabla</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Comando</th>
              <th scope="col">Veces</th>
              <th scope="col">% del total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.intencion}>
                <td>{label(row.intencion)}</td>
                <td>{integer.format(row.total)}</td>
                <td>{percent.format(row.total / metrics.total_comandos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}

export function MetricsView({ onClose }: { onClose: () => void }) {
  const [days, setDays] = useState<number>(30)
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    getMetrics(days)
      .then((m) => {
        if (cancelled) return
        setMetrics(m)
        setError('')
      })
      .catch(() => !cancelled && setError('No se pudieron cargar las métricas.'))
    return () => {
      cancelled = true
    }
  }, [days])

  async function exportCsv() {
    try {
      const blob = await downloadMetricsCsv(days)
      const url = URL.createObjectURL(blob)
      const link = Object.assign(document.createElement('a'), { href: url, download: `raddan-metricas-${days}d.csv` })
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('No se pudo descargar el CSV.')
    }
  }

  const hasData = metrics !== null && metrics.total_comandos > 0
  const median = metrics?.mediana_duracion_ms ?? null

  return (
    <main className="screen">
      <header className="topbar">
        <h1>Métricas de accesibilidad</h1>
        <button type="button" className="secondary" onClick={onClose}>
          Volver
        </button>
      </header>

      <div className="filters" role="group" aria-label="Periodo">
        {RANGES.map((range) => (
          <button
            key={range}
            type="button"
            className={`tab ${days === range ? 'is-active' : ''}`}
            aria-pressed={days === range}
            onClick={() => setDays(range)}
          >
            Últimos {range} días
          </button>
        ))}
        <button type="button" className="secondary" onClick={() => void exportCsv()} disabled={!hasData}>
          Descargar CSV
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!metrics && !error && <p aria-live="polite">Cargando…</p>}

      {metrics && (
        <>
          <section className="tiles" aria-label="Indicadores">
            <article className="tile">
              <h2 className="tile-label">Comandos</h2>
              <p className="tile-value">{integer.format(metrics.total_comandos)}</p>
              <p className="tile-status">en los últimos {days} días</p>
            </article>
            <article className="tile">
              <h2 className="tile-label">Éxito al primer intento</h2>
              <p className="tile-value">{hasData ? percent.format(metrics.tasa_exito) : '—'}</p>
              <Target met={hasData ? metrics.tasa_exito >= SUCCESS_TARGET : null} text="85 % o más" />
            </article>
            <article className="tile">
              <h2 className="tile-label">Tiempo de respuesta (mediana)</h2>
              <p className="tile-value">{median !== null ? `${seconds.format(median / 1000)} s` : '—'}</p>
              <Target met={median !== null ? median < MEDIAN_TARGET_MS : null} text="menos de 2 s" />
            </article>
          </section>
          <p className="note">
            Indicadores de la spec 001, sección 7: autonomía (éxito al primer intento) y tiempo de ejecución. La
            usabilidad percibida (SUS) se mide con un cuestionario aparte.
          </p>
          <TopIntents metrics={metrics} />
        </>
      )}
    </main>
  )
}
