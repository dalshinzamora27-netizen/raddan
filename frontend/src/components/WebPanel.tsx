// Web results and reader mode (spec 003, HU-11 and HU-12). Third-party text is rendered as text only.

import { useEffect, useRef } from 'react'
import { spokenSite, type WebState } from '../commands/web'

function Reader({ state, onBack }: { state: WebState; onBack: () => void }) {
  const current = useRef<HTMLParagraphElement | null>(null)
  const reader = state.reader
  const index = reader?.index ?? 0

  // Keep the paragraph being read in view.
  useEffect(() => {
    current.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [index])

  if (!reader) return null
  const { page } = reader
  return (
    <article className="reader" aria-labelledby="reader-title">
      <header className="reader-head">
        <p className="reader-site">{spokenSite(page.sitio)}</p>
        <h2 id="reader-title">{page.titulo}</h2>
        <div className="button-row">
          {state.results.length > 0 && (
            <button type="button" className="secondary" onClick={onBack}>
              Volver a los resultados
            </button>
          )}
          <a className="secondary" href={page.url} target="_blank" rel="noopener noreferrer">
            Ver la página original
          </a>
        </div>
      </header>
      <div className="reader-body">
        {page.parrafos.map((text, i) => (
          <p
            key={i}
            ref={i === index ? current : undefined}
            className={i === index ? 'is-current' : i < index ? 'is-read' : undefined}
            aria-current={i === index ? 'true' : undefined}
          >
            {text}
          </p>
        ))}
      </div>
      <p className="note">
        Párrafo {index + 1} de {page.parrafos.length}. Di “sigue leyendo”, “vuelve a leer” o “para”.
      </p>
    </article>
  )
}

export function WebPanel({
  state,
  onOpen,
  onBack,
}: {
  state: WebState
  onOpen: (index: number) => void
  onBack: () => void
}) {
  if (state.reader) return <Reader state={state} onBack={onBack} />
  if (state.results.length === 0) return null
  return (
    <section aria-label={`Resultados de internet para ${state.query}`}>
      <h2 className="section-title">
        Internet: “{state.query}” {state.pageNumber > 1 && <span className="hint">(página {state.pageNumber})</span>}
      </h2>
      <ol className="web-results">
        {state.results.map((result, i) => (
          <li key={result.url}>
            <button type="button" className="web-result" onClick={() => onOpen(i)}>
              <span className="result-number" aria-hidden="true">
                {i + 1}
              </span>
              <span className="web-result-title">{result.titulo}</span>
              <span className="result-meta">{spokenSite(result.sitio)}</span>
              {result.descripcion && <span className="web-result-text">{result.descripcion}</span>}
            </button>
          </li>
        ))}
      </ol>
      <p className="note">Di “abre el segundo” o “más resultados”.</p>
    </section>
  )
}
