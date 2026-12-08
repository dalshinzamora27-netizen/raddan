// RNF-09, RNF-10 and RNF-17: cache hit latency and hit ratio, plus "with cache vs without cache" (CA-20.4).
// Phase 1 warms the cache with 10 YouTube topics and 10 Wikipedia questions (20 external calls at most,
// CA-19.2). Phase 2: 200 users ask for those topics with different wordings, which share cache entries.
//   k6 run load/cache.js
import http from 'k6/http'
import { check, sleep } from 'k6'
import { Counter, Rate, Trend } from 'k6/metrics'
import { BASE_URL, createUsers, pick, saveSummary, withToken } from './lib/common.js'

// Each topic with several wordings: the cache key is the normalized query (spec 002, RF-08).
const VIDEO_TOPICS = [
  ['cocina peruana', 'videos de cocina peruana', 'Cocina Peruana'],
  ['musica andina', 'música andina', 'videos de musica andina'],
  ['huaylas', 'el huaylas', 'videos de huaylas'],
  ['ejercicios de respiracion', 'ejercicios de respiración', 'los ejercicios de respiracion'],
  ['noticias de ayacucho', 'Noticias de Ayacucho', 'las noticias de ayacucho'],
  ['los kjarkas', 'Los Kjarkas', 'videos de los kjarkas'],
  ['receta de ceviche', 'la receta de ceviche', 'receta del ceviche'],
  ['documental de machu picchu', 'documental machu picchu', 'un documental de Machu Picchu'],
  ['chistes', 'videos de chistes', 'unos chistes'],
  ['retablo ayacuchano', 'el retablo ayacuchano', 'Retablo Ayacuchano'],
]
const QUESTIONS = [
  ['fotosíntesis', 'la fotosintesis'], ['Machu Picchu', 'machu picchu'], ['José María Arguedas', 'jose maria arguedas'],
  ['volcán', 'un volcan'], ['Ayacucho', 'ayacucho'], ['quinua', 'la quinua'], ['Inti Raymi', 'el inti raymi'],
  ['alpaca', 'la alpaca'], // not "llama": in Wikipedia it is a disambiguation page (404, CA-10.2) ['Pachamama', 'la pachamama'], ['Batalla de Ayacucho', 'la batalla de ayacucho'],
]

const misses = new Counter('cache_misses')
const hitRate = new Rate('cache_hit_rate')
const hitLatency = new Trend('latency_with_cache', true)
const missLatency = new Trend('latency_without_cache', true)

export const options = {
  scenarios: {
    calentar: { executor: 'per-vu-iterations', vus: 1, iterations: 1, exec: 'warm' },
    usuarios: {
      executor: 'ramping-vus',
      exec: 'browse',
      startTime: '45s',
      stages: [
        { duration: '20s', target: 200 },
        { duration: '1m', target: 200 },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: {
    'http_req_duration{scenario:usuarios,endpoint:youtube}': ['p(95)<100'], // RNF-09
    'http_req_duration{scenario:usuarios,endpoint:summary}': ['p(95)<100'], // RNF-17
    'cache_hit_rate{scenario:usuarios}': ['rate>=0.70'], // RNF-10
    'http_req_failed{scenario:usuarios}': ['rate<0.01'],
  },
}

export function setup() {
  return { tokens: createUsers(20, 'cache') }
}

function record(res) {
  const status = res.headers['X-Cache']
  const hit = status === 'HIT'
  hitRate.add(hit)
  if (hit) hitLatency.add(res.timings.duration)
  else {
    misses.add(1)
    missLatency.add(res.timings.duration)
  }
}

function searchVideo(token, q) {
  const res = http.get(`${BASE_URL}/api/media/youtube/search?q=${encodeURIComponent(q)}`, withToken(token, { endpoint: 'youtube' }))
  check(res, { 'videos': (r) => r.status === 200 })
  record(res)
}

function askWikipedia(token, q) {
  const res = http.get(`${BASE_URL}/api/media/web/summary?q=${encodeURIComponent(q)}`, withToken(token, { endpoint: 'summary' }))
  check(res, { 'resumen': (r) => r.status === 200 })
  record(res)
}

export function warm({ tokens }) {
  for (const [first] of VIDEO_TOPICS) searchVideo(tokens[0], first)
  for (const [first] of QUESTIONS) askWikipedia(tokens[0], first)
}

export function browse({ tokens }) {
  const token = tokens[__VU % tokens.length]
  if (Math.random() < 0.5) searchVideo(token, pick(pick(VIDEO_TOPICS)))
  else askWikipedia(token, pick(pick(QUESTIONS)))
  sleep(1 + Math.random() * 2)
}

export const handleSummary = saveSummary('cache')
