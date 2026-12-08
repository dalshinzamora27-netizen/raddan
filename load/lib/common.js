// Shared helpers for the k6 load tests (spec 006, HU-19).
import http from 'k6/http'
import { check, fail } from 'k6'
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js'

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000'
const JSON_HEADERS = { 'Content-Type': 'application/json' }

export function withToken(token, tags = {}) {
  return { headers: { ...JSON_HEADERS, Authorization: `Bearer ${token}` }, tags }
}

export function postJson(path, body, params = {}) {
  return http.post(`${BASE_URL}${path}`, JSON.stringify(body), { headers: JSON_HEADERS, ...params })
}

/** Registers test accounts (carga-…@example.com) and returns their access tokens. */
export function createUsers(count, prefix) {
  const run = `${Date.now()}`
  const tokens = []
  for (let i = 0; i < count; i++) {
    const res = postJson('/api/auth/register', {
      nombre: `Carga ${i}`,
      email: `carga-${prefix}-${run}-${i}@example.com`,
      password: 'carga-segura-123',
    })
    if (!check(res, { 'cuenta de prueba creada': (r) => r.status === 201 })) {
      fail(`No se pudo crear la cuenta de prueba: HTTP ${res.status}. ¿Se levantó con docker-compose.loadtest.yml?`)
    }
    tokens.push(res.json('access_token'))
  }
  return tokens
}

/** Saves the summary as JSON in docs/resultados/ (CA-19.3); run k6 from the repository root. */
export function saveSummary(name) {
  return (data) => {
    // setup_data holds the test accounts' tokens: never written to a file that goes to the repository.
    const { setup_data: _tokens, ...publicData } = data
    return {
      stdout: textSummary(data, { indent: ' ', enableColors: true }),
      [`docs/resultados/${name}.json`]: JSON.stringify(publicData, null, 2),
    }
  }
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)]
}
