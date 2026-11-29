import { aiConfig, registry } from '../../src/config'
import { AskRequestSchema, buildMessages, cacheKey, sha256Hex, splitFollowups, verifiedTelemetry, type AskDone, type AskMeta, type Subject } from '../../src/shared/ask'
import { identifyFacts } from '../../src/shared/identify'
import { identifyDeps } from '../_lib/identifyDeps'
import { AllProvidersFailed, streamWithFailover } from '../../src/shared/failover'
import { encodeSse } from '../../src/shared/sse'
import { AskEnvSchema, json, parseEnv, type Env } from '../_lib/env'
import { buildProviders } from '../_lib/providers'

// Headers honoured only when EVAL_MODE=1, so production traffic cannot switch providers off or bypass cache.
const DISABLE_HEADER = 'x-sideradeck-disable-providers'
const BYPASS_CACHE_HEADER = 'x-sideradeck-bypass-cache'
const CACHE_ORIGIN = 'https://qa-cache.sideradeck.internal'

type CachedAnswer = { answer: string; followups: string[]; provider: string }

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const cfg = parseEnv(AskEnvSchema, env)
  const parsed = AskRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return json(400, { error: 'Invalid request', issues: parsed.error.issues.map((i) => i.path.join('.')) })
  const req = parsed.data
  if (req.question.length > aiConfig.limits.maxQuestionChars) return json(400, { error: `Question longer than ${aiConfig.limits.maxQuestionChars} characters` })

  const body = registry.bodies.find((b) => b.id === req.selectedBodyId)
  const tier = aiConfig.tiers.find((t) => t.id === req.ageTierId)
  if (!body || !tier) return json(400, { error: 'Unknown body or age tier' })

  // Grounding is always server-side: registry telemetry, or facts recomputed from ids for identify.
  let subject: Subject = { name: body.name, data: verifiedTelemetry(body) }
  if (req.identify) {
    const facts = identifyFacts(req.identify, await identifyDeps(request.url))
    if (!facts) return json(400, { error: 'Unknown observer or target' })
    subject = { name: `${facts.subject} (seen ${facts.observer.toLowerCase()})`, data: { subject: facts.subject, observer: facts.observer, ...facts.facts } }
  }
  const injected = subject.data
  const configHash = (
    await sha256Hex(
      JSON.stringify({
        aiConfig,
        models: [cfg.LLM_PROVIDER_ORDER, env.GROQ_MODEL, env.GROQ_REASONING_EFFORT, env.GEMINI_MODEL, env.WORKERS_AI_MODEL],
      }),
    )
  ).slice(0, 12)
  const bypassCache = cfg.EVAL_MODE === '1' && request.headers.get(BYPASS_CACHE_HEADER) === '1'
  const cache = caches.default
  const cacheReq = new Request(`${CACHE_ORIGIN}/qa/${await cacheKey(req, `${registry.version}-${configHash}`)}`)
  const hit = bypassCache ? undefined : await cache.match(cacheReq)

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>()
  const writer = writable.getWriter()
  const enc = new TextEncoder()
  const send = (event: string, payload: unknown) => writer.write(enc.encode(encodeSse(event, payload)))

  const run = async () => {
    try {
      if (hit) {
        const c = await hit.json<CachedAnswer>()
        await send('meta', { provider: c.provider, cache: 'hit', ttftMs: 0, attempts: [], injected } satisfies AskMeta)
        await send('token', { t: c.answer })
        await send('done', { followups: c.followups } satisfies AskDone)
        return
      }
      const disabled = cfg.EVAL_MODE === '1' ? (request.headers.get(DISABLE_HEADER) ?? '').split(',').map((s) => s.trim()) : []
      const { providers, skipped } = buildProviders(env, cfg.LLM_PROVIDER_ORDER, tier.excludedProviders, disabled)
      const messages = buildMessages(aiConfig, tier, subject, req.activePov, req.question)
      const r = await streamWithFailover(providers, messages, {
        ttftTimeoutMs: cfg.LLM_TTFT_TIMEOUT_MS,
        maxTokens: aiConfig.limits.maxOutputTokens,
        temperature: aiConfig.limits.temperature,
      }).catch((e: unknown) => {
        if (e instanceof AllProvidersFailed) throw new AllProvidersFailed([...skipped, ...e.attempts])
        throw e
      })

      await send('meta', { provider: r.provider, cache: 'miss', ttftMs: r.ttftMs, attempts: [...skipped, ...r.attempts], injected } satisfies AskMeta)
      let full = r.first
      await send('token', { t: r.first })
      for (;;) {
        const n = await r.rest.next()
        if (n.done) break
        full += n.value
        await send('token', { t: n.value })
      }
      const { answer, followups } = splitFollowups(full)
      await send('done', { followups } satisfies AskDone)
      const cached: CachedAnswer = { answer, followups, provider: r.provider }
      waitUntil(cache.put(cacheReq, new Response(JSON.stringify(cached), { headers: { 'cache-control': `max-age=${cfg.QA_CACHE_TTL_S}` } })))
    } catch (e) {
      console.error('[ask]', e instanceof Error ? e.message : e)
      await send('error', {
        message: e instanceof AllProvidersFailed ? 'All AI providers are unavailable right now. Try again shortly.' : 'The guide could not answer.',
        attempts: e instanceof AllProvidersFailed ? e.attempts : [],
      })
    } finally {
      await writer.close()
    }
  }

  waitUntil(run())
  return new Response(readable, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  })
}
