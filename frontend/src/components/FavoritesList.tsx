// Favorites read aloud by "mis favoritos" (spec 004, CA-15.2), also clickable for the companion.

import type { Favorite } from '../api/users'

const TYPE_LABEL: Record<Favorite['tipo'], string> = { video: 'Video', pagina: 'Página', contacto: 'Contacto' }

export function FavoritesList({ favorites, onOpen }: { favorites: Favorite[]; onOpen: (f: Favorite) => void }) {
  return (
    <section aria-labelledby="favorites-title">
      <h2 id="favorites-title">Mis favoritos</h2>
      {favorites.length === 0 ? (
        <p className="note">Todavía no hay favoritos.</p>
      ) : (
        <ol className="favorites">
          {favorites.map((favorite, i) => (
            <li key={favorite.id}>
              <button type="button" className="favorite" onClick={() => onOpen(favorite)}>
                <span className="result-number" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="favorite-title">{favorite.titulo}</span>
                <span className="result-meta">{TYPE_LABEL[favorite.tipo]}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
