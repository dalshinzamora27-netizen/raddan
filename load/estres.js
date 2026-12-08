// RNF-22 / CA-20.4: increasing arrival rate on /interpret until the system saturates.
// Run it with 1 replica and with 3 replicas and compare the throughput reached:
//   docker compose -f docker-compose.yml -f docker-compose.loadtest.yml up -d --scale gateway=1 --scale assistant=1
//   k6 run -e REPLICAS=1 load/estres.js
//   docker compose -f docker-compose.yml -f docker-compose.loadtest.yml up -d --scale gateway=3 --scale assistant=3
//   k6 run -e REPLICAS=3 load/estres.js
import { check } from 'k6'
import { createUsers, pick, postJson, saveSummary, withToken } from './lib/common.js'

const PHRASES = ['pausa', 'busca videos de cocina peruana', 'qué es la fotosíntesis', 'sube el volumen', 'abre el tercero']
const REPLICAS = __ENV.REPLICAS || '1'

export const options = {
  scenarios: {
    estres: {
      executor: 'ramping-arrival-rate',
      startRate: 50,
      timeUnit: '1s',
      preAllocatedVUs: 200,
      maxVUs: 1500,
      stages: [
        { duration: '20s', target: 200 },
        { duration: '20s', target: 400 },
        { duration: '20s', target: 600 },
        { duration: '20s', target: 800 },
        { duration: '20s', target: 1000 },
        { duration: '20s', target: 1200 },
      ],
    },
  },
  // No pass/fail threshold: this test looks for the limit. Requests over 1 s count as "too slow".
  thresholds: { 'http_req_duration': [{ threshold: 'p(95)<1000', abortOnFail: false }] },
}

export function setup() {
  return { tokens: createUsers(50, 'estres') }
}

export default function ({ tokens }) {
  const res = postJson(
    '/api/assistant/interpret',
    { texto: pick(PHRASES) },
    withToken(tokens[__ITER % tokens.length], { endpoint: 'interpret' }),
  )
  check(res, { ok: (r) => r.status === 200 })
}

export const handleSummary = saveSummary(`estres-${REPLICAS}-replicas`)
