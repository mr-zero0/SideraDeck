import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSse } from '../../src/shared/sse'
import { onRequestPost } from './ask'

const env = {
  LLM_PROVIDER_ORDER: 'groq,gemini,workers-ai',
  LLM_TTFT_TIMEOUT_MS: '500',
  QA_CACHE_TTL_S: '60',
  EVAL_MODE: '1',
  GROQ_BASE_URL: 'https://groq.test/v1',
  GROQ_MODEL: 'g',
  GROQ_API_KEY: 'k',
  GEMINI_BASE_URL: 'https://gemini.test/v1',
  GEMINI_MODEL: 'm',
  GEMINI_API_KEY: 'k',
}

const openAiStream = (...deltas: string[]) =>
  new Response(deltas.map((d) => `data: ${JSON.stringify({ choices: [{ delta: { content: d } }] })}\n\n`).join('') + 'data: [DONE]\n\n')

let store: Map<string, Response>
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  store = new Map()
  vi.stubGlobal('caches', {
    default: {
      match: async (r: Request) => store.get(r.url)?.clone(),
      put: async (r: Request, res: Response) => void store.set(r.url, res),
    },
  })
  fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input)
    // Static assets the identify path reads (trajectories, star catalog).
    if (url.startsWith('https://app.test/data/')) return new Response(readFileSync(`public${new URL(url).pathname}`, 'utf8'))
    if (url.startsWith('https://groq.test')) return new Response('rate limited', { status: 429 })
    return openAiStream('Mars has a mean temperature of ', '-65 °C.', '\nFOLLOWUPS:\n- Why?\n- How?\n- When?')
  })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

async function call(body: unknown, headers: Record<string, string> = {}, customEnv: Record<string, string | undefined> = env) {
  const pending: Promise<unknown>[] = []
  const request = new Request('https://app.test/api/ask', { method: 'POST', body: JSON.stringify(body), headers })
  const ctx = { request, env: customEnv, waitUntil: (p: Promise<unknown>) => void pending.push(p) }
  const res = await onRequestPost(ctx as unknown as Parameters<typeof onRequestPost>[0])
  const events: { event: string; data: unknown }[] = []
  if (res.body) for await (const m of readSse(res.body)) events.push({ event: m.event, data: JSON.parse(m.data) })
  await Promise.all(pending)
  return { res, events }
}

const ask = { question: 'How cold is Mars?', selectedBodyId: 'mars', activePov: 'orbital', ageTierId: 'cadet' }

describe('POST /api/ask', () => {
  it('fails over from a rate-limited provider and streams meta, tokens and follow-ups', async () => {
    const { res, events } = await call(ask)
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    const meta = events[0]?.data as { provider: string; cache: string; attempts: { provider: string; ok: boolean; error?: string }[]; injected: { meanTemperatureC: number } }
    expect(events[0]?.event).toBe('meta')
    expect(meta.provider).toBe('gemini')
    expect(meta.cache).toBe('miss')
    expect(meta.injected.meanTemperatureC).toBe(-65)
    expect(meta.attempts.map((a) => [a.provider, a.ok])).toEqual([
      ['workers-ai', false],
      ['groq', false],
      ['gemini', true],
    ])
    expect(events.filter((e) => e.event === 'token').length).toBe(3)
    expect(events.at(-1)).toEqual({ event: 'done', data: { followups: ['Why?', 'How?', 'When?'] } })
  })

  it('serves a repeated question from the edge cache without calling a provider', async () => {
    await call(ask)
    fetchMock.mockClear()
    const { events } = await call({ ...ask, question: 'how COLD is mars' })
    expect(fetchMock).not.toHaveBeenCalled()
    expect((events[0]?.data as { cache: string }).cache).toBe('hit')
    expect((events[1]?.data as { t: string }).t).toBe('Mars has a mean temperature of -65 °C.')
  })

  it('keeps Gemini out of the Explorer tier and reports when nothing is left', async () => {
    const { events } = await call({ ...ask, ageTierId: 'explorer' })
    const err = events.at(-1)
    expect(err?.event).toBe('error')
    const attempts = (err?.data as { attempts: { provider: string; error?: string }[] }).attempts
    expect(attempts.find((a) => a.provider === 'gemini')?.error).toBe('excluded for this age tier')
  })

  it('lets an eval run disable providers or bypass cache only when EVAL_MODE=1', async () => {
    const { events } = await call(ask, { 'x-sideradeck-disable-providers': 'gemini' })
    expect(events.at(-1)?.event).toBe('error')

    await call(ask)
    const bypassed = await call(ask, { 'x-sideradeck-bypass-cache': '1' })
    expect((bypassed.events[0]?.data as { cache: string }).cache).toBe('miss')

    const prod = await call(ask, { 'x-sideradeck-bypass-cache': '1' }, { ...env, EVAL_MODE: '0' })
    expect((prod.events[0]?.data as { cache: string }).cache).toBe('hit')
  })

  it('invalidates the cache key when model config changes', async () => {
    await call(ask)
    const nextModel = await call(ask, {}, { ...env, GEMINI_MODEL: 'm2' })
    expect((nextModel.events[0]?.data as { cache: string }).cache).toBe('miss')
  })

  it('grounds "what am I looking at?" in facts the server recomputes from ids', async () => {
    const identify = { observer: { kind: 'body', id: 'mars' }, target: { kind: 'body', id: 'earth' }, dateIso: '2026-11-25T10:30:00.000Z' }
    const { events } = await call({ ...ask, question: 'What am I looking at?', identify })
    const injected = (events[0]?.data as { injected: Record<string, unknown> }).injected
    expect(injected.subject).toBe('Earth')
    expect(injected.observer).toBe('On Mars')
    expect(injected.light_time_minutes).toBeGreaterThan(9)
  })

  it('rejects identify requests for unknown objects', async () => {
    const identify = { observer: { kind: 'body', id: 'mars' }, target: { kind: 'star', id: 'Krypton' }, dateIso: '2026-11-25T10:30:00.000Z' }
    expect((await call({ ...ask, identify })).res.status).toBe(400)
  })

  it('rejects malformed and unknown-body requests with 400', async () => {
    expect((await call({ question: '' })).res.status).toBe(400)
    expect((await call({ ...ask, selectedBodyId: 'vulcan' })).res.status).toBe(400)
  })
})
