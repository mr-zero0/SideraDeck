import { describe, expect, it } from 'vitest'
import { aiConfig, getBody } from '../config'
import { buildMessages, cacheKey, normalizeQuestion, splitFollowups, verifiedTelemetry, type AskRequest } from './ask'
import { AllProvidersFailed, streamWithFailover, type LlmProvider } from './failover'
import { createSseParser, encodeSse, readSse, type SseMessage } from './sse'

const tier = aiConfig.tiers[0]
if (!tier) throw new Error('no tiers')

async function* tokens(...t: string[]) {
  for (const x of t) yield x
}
const ok = (id: string, ...t: string[]): LlmProvider => ({ id, stream: async () => tokens(...t) })
const broken = (id: string): LlmProvider => ({
  id,
  stream: async () => {
    throw new Error('HTTP 429')
  },
})
const hangs = (id: string): LlmProvider => ({
  id,
  stream: (_m, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
})
const opts = { ttftTimeoutMs: 50, maxTokens: 10, temperature: 0 }

describe('provider failover', () => {
  it('uses the first healthy provider and records every attempt', async () => {
    const r = await streamWithFailover([broken('groq'), hangs('gemini'), ok('workers-ai', '', 'Hi', ' there')], [], opts)
    expect(r.provider).toBe('workers-ai')
    expect(r.first).toBe('Hi')
    expect(r.attempts.map((a) => [a.provider, a.ok])).toEqual([
      ['groq', false],
      ['gemini', false],
      ['workers-ai', true],
    ])
    expect(r.attempts[1]?.error).toMatch(/no first token/)
    expect((await r.rest.next()).value).toBe(' there')
  })

  it('throws with the full attempt log when every provider fails', async () => {
    await expect(streamWithFailover([broken('a'), ok('b')], [], opts)).rejects.toBeInstanceOf(AllProvidersFailed)
  })
})

describe('SSE', () => {
  it('parses messages split across arbitrary chunk boundaries', () => {
    const out: SseMessage[] = []
    const p = createSseParser((m) => out.push(m))
    const wire = encodeSse('token', { t: 'a' }) + ': keep-alive\n\n' + encodeSse('done', { followups: [] })
    for (const ch of wire) p.push(ch)
    expect(out).toEqual([
      { event: 'token', data: '{"t":"a"}' },
      { event: 'done', data: '{"followups":[]}' },
    ])
  })

  it('reads an OpenAI-style data-only stream', async () => {
    const body = new Response('data: {"x":1}\n\ndata: [DONE]\n\n').body
    if (!body) throw new Error('no body')
    const msgs: SseMessage[] = []
    for await (const m of readSse(body)) msgs.push(m)
    expect(msgs.map((m) => m.data)).toEqual(['{"x":1}', '[DONE]'])
  })
})

describe('prompt and cache', () => {
  it('grounds the prompt in registry telemetry and the tier style', () => {
    const [system, user] = buildMessages(aiConfig, tier, { name: 'Mars', data: verifiedTelemetry(getBody('mars')) }, 'orbital', 'How cold is it?')
    expect(system?.content).toContain(tier.style)
    expect(system?.content).not.toMatch(/\{\{/)
    expect(user?.content).toContain('"meanTemperatureC":-65')
    expect(user?.content).toContain('QUESTION: How cold is it?')
  })

  it('splits follow-up questions from the answer', () => {
    const r = splitFollowups('Mars is cold.\nFOLLOWUPS:\n- Why is it red?\n2) Does it have water?\n* How big is it?\n- extra')
    expect(r.answer).toBe('Mars is cold.')
    expect(r.followups).toEqual(['Why is it red?', 'Does it have water?', 'How big is it?'])
  })

  it('maps trivially different questions to the same cache key and differentiates config tags', async () => {
    const base: AskRequest = { question: 'How cold is Mars?', selectedBodyId: 'mars', activePov: 'orbital', ageTierId: 'cadet' }
    expect(normalizeQuestion('  HOW cold is   Mars?? ')).toBe('how cold is mars')
    expect(await cacheKey(base, 1)).toBe(await cacheKey({ ...base, question: 'how COLD is mars' }, 1))
    expect(await cacheKey(base, 1)).not.toBe(await cacheKey({ ...base, ageTierId: 'scholar' }, 1))
    expect(await cacheKey(base, '1-abc')).not.toBe(await cacheKey(base, '1-def'))
  })
})
