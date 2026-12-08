// Fixed answers for external services (CA-18.3): YouTube, Wikipedia and web pages.

import type { Page } from '@playwright/test'

export const VIDEOS = [1, 2, 3, 4, 5].map((n) => ({
  id: `video${n}`,
  titulo: `Ceviche clásico paso ${n}`,
  canal: 'Cocina Fácil',
  miniatura: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
  duracion_segundos: 300 + n,
}))

export const SUMMARY = {
  titulo: 'Fotosíntesis',
  extracto: 'La fotosíntesis es el proceso por el que las plantas convierten la luz en energía química.',
  url: 'https://es.wikipedia.org/wiki/Fotos%C3%ADntesis',
  fuente: 'Wikipedia',
}

export const WEB_RESULTS = [
  { titulo: 'Horarios de buses a Lima', url: 'https://buses.example/lima', sitio: 'www.buses.example', descripcion: 'Salidas diarias' },
  { titulo: 'Terminal terrestre', url: 'https://terminal.example/', sitio: 'terminal.example', descripcion: 'Información' },
]

export const PAGE = {
  titulo: 'Horarios de buses a Lima',
  url: 'https://buses.example/lima',
  sitio: 'buses.example',
  parrafos: [
    'Los buses a Lima salen todos los días desde el terminal de Ayacucho.',
    'El viaje dura alrededor de nueve horas por la carretera Los Libertadores.',
    'Se recomienda comprar el pasaje con un día de anticipación.',
  ],
}

export async function mockExternalServices(page: Page) {
  await page.route('**/api/media/youtube/search**', (route) =>
    route.fulfill({ json: { consulta: 'ceviche', resultados: VIDEOS }, headers: { 'X-Cache': 'HIT' } }),
  )
  await page.route('**/api/media/web/summary**', (route) => {
    const topic = new URL(route.request().url()).searchParams.get('q') ?? ''
    return topic.includes('fotos')
      ? route.fulfill({ json: SUMMARY })
      : route.fulfill({ status: 404, json: { detail: 'Wikipedia no tiene ese tema' } })
  })
  await page.route('**/api/media/web/search**', (route) =>
    route.fulfill({ json: { consulta: 'buses', pagina: 1, proveedor: 'wikipedia', resultados: WEB_RESULTS } }),
  )
  await page.route('**/api/media/web/read**', (route) => route.fulfill({ json: PAGE }))
}
