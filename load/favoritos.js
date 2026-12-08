// RNF-19: 200 simultaneous users reading favorites and history (served by the read replica, RNF-20).
//   k6 run load/favoritos.js
import http from 'k6/http'
import { check, sleep } from 'k6'
import { BASE_URL, createUsers, postJson, saveSummary, withToken } from './lib/common.js'

export const options = {
  scenarios: {
    lectores: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 200 },
        { duration: '1m', target: 200 },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    'http_req_duration{endpoint:favorites}': ['p(95)<150'], // RNF-19
    'http_req_duration{endpoint:history}': ['p(95)<150'], // RNF-19
    http_req_failed: ['rate<0.01'],
  },
}

export function setup() {
  const tokens = createUsers(50, 'favoritos')
  // Every account gets 8 favorites and a few commands, so the reads return real rows.
  for (const token of tokens) {
    for (let i = 1; i <= 8; i++) {
      postJson('/api/users/me/favorites', { tipo: 'video', referencia: `vid${i}`, titulo: `Video favorito ${i}` }, withToken(token))
    }
    for (let i = 1; i <= 5; i++) {
      postJson(
        '/api/users/me/commands',
        { texto_reconocido: `comando ${i}`, intencion: 'ayuda', exito: true, duracion_ms: 800 },
        withToken(token),
      )
    }
  }
  return { tokens }
}

export default function ({ tokens }) {
  const token = tokens[__VU % tokens.length]
  const favorites = http.get(`${BASE_URL}/api/users/me/favorites`, withToken(token, { endpoint: 'favorites' }))
  check(favorites, { 'favoritos leídos': (r) => r.status === 200 && r.json().length === 8 })
  const history = http.get(`${BASE_URL}/api/users/me/commands?limit=5`, withToken(token, { endpoint: 'history' }))
  check(history, { 'historial leído': (r) => r.status === 200 })
  sleep(1 + Math.random() * 2)
}

export const handleSummary = saveSummary('favoritos')
