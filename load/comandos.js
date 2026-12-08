// RNF-01 and RNF-02: 200 simultaneous users giving voice commands.
// Each command = interpret the phrase + log it (what the frontend does), with 1-3 s between commands.
//   k6 run load/comandos.js
import { check, sleep } from 'k6'
import { createUsers, pick, postJson, saveSummary, withToken } from './lib/common.js'

const PHRASES = [
  'busca videos de cocina peruana', 'pon el segundo', 'pausa', 'continúa', 'sube el volumen',
  'adelanta 30 segundos', 'qué es la fotosíntesis', 'busca en internet horarios de buses a Lima',
  'abre el tercero', 'sigue leyendo', 'mis favoritos', 'qué hora es', 'ayuda', 'repite', 'más despacio',
]

export const options = {
  scenarios: {
    usuarios: {
      executor: 'ramping-vus',
      stages: [
        { duration: '30s', target: 200 },
        { duration: '1m', target: 200 },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    'http_req_duration{endpoint:interpret}': ['p(95)<300'], // RNF-01
    http_req_failed: ['rate<0.01'], // RNF-02
  },
}

export function setup() {
  return { tokens: createUsers(50, 'comandos') }
}

export default function ({ tokens }) {
  const token = tokens[__VU % tokens.length]
  const texto = pick(PHRASES)
  const started = Date.now()
  const res = postJson('/api/assistant/interpret', { texto }, withToken(token, { endpoint: 'interpret' }))
  check(res, { 'intención reconocida': (r) => r.status === 200 && r.json('intencion') !== 'desconocido' })

  const log = postJson(
    '/api/users/me/commands',
    { texto_reconocido: texto, intencion: res.json('intencion') || 'desconocido', exito: res.status === 200, duracion_ms: Date.now() - started },
    withToken(token, { endpoint: 'log' }),
  )
  check(log, { 'comando registrado': (r) => r.status === 202 })
  sleep(1 + Math.random() * 2)
}

export const handleSummary = saveSummary('comandos')
