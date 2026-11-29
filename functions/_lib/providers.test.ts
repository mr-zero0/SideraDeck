import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildProviders, openAiCompatible, workersAi } from './providers'

const env = {
  GROQ_API_KEY: 'test-key',
  GROQ_BASE_URL: 'https://example.test/v1',
  GROQ_MODEL: 'test-model',
}

describe('buildProviders', () => {
  it('keeps the configured order and reports why providers were skipped', () => {
    const { providers, skipped } = buildProviders(env, ['groq', 'gemini', 'workers-ai'], [], [])
    expect(providers.map((p) => p.id)).toEqual(['groq'])
    expect(skipped.map((s) => [s.provider, s.error])).toEqual([
      ['gemini', 'not configured'],
      ['workers-ai', 'not configured'],
    ])
  })

  it('honours tier exclusions and eval-only disables', () => {
    const excluded = buildProviders(env, ['groq'], ['groq'], [])
    expect(excluded.providers).toHaveLength(0)
    expect(excluded.skipped[0]?.error).toBe('excluded for this age tier')
    expect(buildProviders(env, ['groq'], [], ['groq']).skipped[0]?.error).toBe('disabled by eval run')
  })
})

describe('openAiCompatible', () => {
  afterEach(() => vi.unstubAllGlobals())

  async function sentBody(reasoningEffort?: string) {
    const fetchMock = vi.fn(async () => new Response('data: [DONE]\n\n'))
    vi.stubGlobal('fetch', fetchMock)
    const provider = openAiCompatible('groq', 'https://example.test/v1', 'k', 'm', reasoningEffort)
    await provider.stream([{ role: 'user', content: 'hi' }], { signal: new AbortController().signal, maxTokens: 10, temperature: 0 })
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    return JSON.parse(String(init.body)) as Record<string, unknown>
  }

  it('sends reasoning_effort only when configured', async () => {
    expect(await sentBody('low')).toMatchObject({ model: 'm', reasoning_effort: 'low' })
    expect(await sentBody()).not.toHaveProperty('reasoning_effort')
  })
})

describe('workersAi', () => {
  it('preserves both string and numeric response chunks in SSE streams', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        const enc = new TextEncoder()
        c.enqueue(enc.encode('data: {"response":"Gravity is"}\n\n'))
        c.enqueue(enc.encode('data: {"response":3.7}\n\n'))
        c.enqueue(enc.encode('data: {"response":" m/s² or "}\n\n'))
        c.enqueue(enc.encode('data: {"response":0}\n\n'))
        c.enqueue(enc.encode('data: [DONE]\n\n'))
        c.close()
      },
    })
    const ai = { run: async () => stream } as unknown as Ai
    const provider = workersAi(ai, '@cf/meta/llama-3.3-70b-instruct-fp8-fast')
    const iter = await provider.stream([{ role: 'user', content: 'hi' }], { signal: new AbortController().signal, maxTokens: 10, temperature: 0 })
    const out: string[] = []
    for await (const tok of iter) out.push(tok)
    expect(out.join('')).toBe('Gravity is 3.7 m/s² or 0')
  })
})
