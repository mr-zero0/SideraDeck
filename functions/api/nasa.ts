import { z } from 'zod'
import nasaJson from '../../config/nasa-config.json'
import { NasaEnvSchema, json, parseEnv, type Env } from '../_lib/env'

const NasaConfigSchema = z.object({
  version: z.literal(1),
  sources: z.record(
    z.string(),
    z.object({ base: z.enum(['api', 'images']), path: z.string().startsWith('/'), params: z.array(z.string()), needsKey: z.boolean() }),
  ),
  maxParamLength: z.number().int().positive(),
})
const nasaConfig = NasaConfigSchema.parse(nasaJson)

/**
 * Allow-listed, edge-cached proxy for NASA Open APIs. The API key stays server-side and only
 * configured sources and parameters pass through, so this cannot be used as an open proxy.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const cfg = parseEnv(NasaEnvSchema, env)
  const url = new URL(request.url)
  const sourceId = url.searchParams.get('source') ?? ''
  const source = nasaConfig.sources[sourceId]
  if (!source) return json(400, { error: `Unknown source. Allowed: ${Object.keys(nasaConfig.sources).join(', ')}` })

  const upstream = new URL((source.base === 'api' ? cfg.NASA_API_BASE : cfg.NASA_IMAGES_BASE).replace(/\/$/, '') + source.path)
  for (const name of source.params) {
    const v = url.searchParams.get(name)
    if (v === null) continue
    if (v.length > nasaConfig.maxParamLength) return json(400, { error: `Parameter ${name} too long` })
    upstream.searchParams.set(name, v)
  }

  // Cache key excludes the API key.
  const cacheReq = new Request(upstream.toString())
  const cache = caches.default
  const hit = await cache.match(cacheReq)
  if (hit) return withHeader(hit, 'x-cache', 'HIT')

  if (source.needsKey) upstream.searchParams.set('api_key', cfg.NASA_API_KEY)
  const res = await fetch(upstream.toString(), { headers: { accept: 'application/json' } })
  if (!res.ok) return json(502, { error: `NASA upstream returned HTTP ${res.status}` })

  const fresh = new Response(await res.text(), {
    headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${cfg.NASA_CACHE_TTL_S}` },
  })
  waitUntil(cache.put(cacheReq, fresh.clone()))
  return withHeader(fresh, 'x-cache', 'MISS')
}

function withHeader(res: Response, name: string, value: string): Response {
  const out = new Response(res.body, res)
  out.headers.set(name, value)
  return out
}
