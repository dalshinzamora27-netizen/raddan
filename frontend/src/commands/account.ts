// Account commands (spec 004): pure helpers for favorites, history, preferences and confirmations.

import type { CommandEntry, Favorite, Preferences } from '../api/users'
import type { Video } from './youtube'

export const ACCOUNT_INTENTS = new Set([
  'favorito_guardar',
  'favoritos_listar',
  'favorito_abrir',
  'favorito_borrar',
  'historial_leer',
  'historial_borrar',
  'preferencia_texto',
  'preferencia_contraste',
  'preferencia_volumen',
  'confirmar_si',
  'confirmar_no',
])

/** Need a logged-in companion account. Preferences also work for guests (locally only). */
export const NEEDS_SESSION = new Set([
  'favorito_guardar',
  'favoritos_listar',
  'favorito_abrir',
  'favorito_borrar',
  'historial_leer',
  'historial_borrar',
])

export const TEXT_SIZE = { min: 16, max: 40, step: 4 } as const
const MAX_READ = 10

export const ACC_MESSAGES = {
  noSession: 'Para guardar favoritos e historial, tu acompañante debe iniciar sesión en la configuración.',
  nothingToSave: 'No hay ningún video abierto para guardar.',
  saved: (title: string) => `Guardé en favoritos: ${title}.`,
  noFavorites: "Todavía no tienes favoritos. Con un video abierto, di 'Raddan, guarda en favoritos'.",
  favOutOfRange: (n: number) => (n === 1 ? 'Solo tienes 1 favorito.' : `Solo tienes ${n} favoritos.`),
  pageNotYet: 'Abrir contactos guardados llegará pronto.',
  confirmDeleteFavorite: (title: string) => `¿Seguro que quieres borrar ${title} de tus favoritos? Di sí o no.`,
  deletedFavorite: (title: string) => `Borré ${title} de tus favoritos.`,
  confirmDeleteHistory: '¿Seguro que quieres borrar todo tu historial? Di sí o no.',
  historyDeleted: 'Listo, borré tu historial.',
  notDeleted: 'De acuerdo, no borré nada.',
  nothingToConfirm: 'No hay nada que confirmar.',
  emptyHistory: 'Todavía no hay comandos en tu historial.',
  textBigger: 'Letra más grande.',
  textSmaller: 'Letra más pequeña.',
  textMax: 'La letra ya está en el tamaño máximo.',
  textMin: 'La letra ya está en el tamaño mínimo.',
  contrastOn: 'Alto contraste activado.',
  contrastOff: 'Alto contraste desactivado.',
  defaultVolume: (v: number) => `Los videos empezarán con volumen ${v}.`,
  sessionExpired: 'Tu sesión terminó. Pide a tu acompañante que vuelva a ingresar.',
  error: 'No pude completar eso. Intenta de nuevo en un momento.',
} as const

export function isAccountIntent(intent: string): boolean {
  return ACCOUNT_INTENTS.has(intent)
}

export function describeFavorites(favorites: Favorite[]): string {
  if (favorites.length === 0) return ACC_MESSAGES.noFavorites
  const shown = favorites.slice(0, MAX_READ)
  const list = shown.map((f, i) => `${i + 1}: ${f.titulo}.`).join(' ')
  const intro = favorites.length === 1 ? 'Tienes 1 favorito.' : `Tienes ${favorites.length} favoritos.`
  const more = favorites.length > MAX_READ ? ` Y ${favorites.length - MAX_READ} más en la pantalla.` : ''
  return `${intro} ${list}${more} ¿Cuál abro?`
}

export function describeHistory(commands: CommandEntry[]): string {
  if (commands.length === 0) return ACC_MESSAGES.emptyHistory
  const list = commands.map((c, i) => `${i + 1}: ${c.texto_reconocido}.`).join(' ')
  return `Tus últimos comandos fueron: ${list}`
}

export function favoriteAt(favorites: Favorite[], index: number): Favorite | null {
  return index >= 1 && index <= favorites.length ? favorites[index - 1] : null
}

export function favoriteToVideo(favorite: Favorite): Video {
  return {
    id: favorite.referencia,
    titulo: favorite.titulo,
    canal: '',
    miniatura: `https://i.ytimg.com/vi/${encodeURIComponent(favorite.referencia)}/mqdefault.jpg`,
    duracion_segundos: null,
  }
}

export function changeTextSize(
  preferences: Preferences,
  direction: unknown,
): { preferences: Preferences; say: string } {
  const bigger = direction !== 'bajar'
  const next = preferences.tamano_texto + (bigger ? TEXT_SIZE.step : -TEXT_SIZE.step)
  if (next > TEXT_SIZE.max) return { preferences, say: ACC_MESSAGES.textMax }
  if (next < TEXT_SIZE.min) return { preferences, say: ACC_MESSAGES.textMin }
  return {
    preferences: { ...preferences, tamano_texto: next },
    say: bigger ? ACC_MESSAGES.textBigger : ACC_MESSAGES.textSmaller,
  }
}

export type PendingConfirmation =
  | { kind: 'borrar_favorito'; favorite: Favorite; expiresAt: number }
  | { kind: 'borrar_historial'; expiresAt: number }

export function activeConfirmation(pending: PendingConfirmation | null, now: number): PendingConfirmation | null {
  return pending && now <= pending.expiresAt ? pending : null
}
