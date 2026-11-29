import type { ChatMessage, ProviderAttempt } from '../../src/shared/ask'
import type { LlmProvider, StreamOptions } from '../../src/shared/failover'
import { readSse } from '../../src/shared/sse'
import type { Env } from './env'

type DeltaPicker = (json: unknown) => unknown

const openAiDelta: DeltaPicker = (j) => (j as { choices?: { delta?: { content?: unknown } }[] }).choices?.[0]?.delta?.content
const workersAiDelta: DeltaPicker = (j) => (j as { response?: unknown }).response

async function* deltas(body: ReadableStream<Uint8Array>, pick: DeltaPicker): AsyncGenerator<string> {
  let prev = ''
  for await (const m of readSse(body)) {
    if (m.data === '[DONE]') return
    const t = pick(JSON.parse(m.data))
    if (typeof t === 'string' && t) {
      prev = t.slice(-1)
      yield t
    } else if (typeof t === 'number') {
      // Workers AI strips leading space when serializing numeric tokens as JSON numbers.
      const out = /[a-zA-Z,:;]$/.test(prev) ? ` ${t}` : String(t)
      prev = out.slice(-1)
      yield out
    }
  }
}

/** Groq and Gemini both expose an OpenAI-compatible streaming endpoint, so one adapter serves both. */
// Reasoning models spend hidden tokens before the answer, and those count against max_tokens.
export function openAiCompatible(id: string, baseUrl: string, apiKey: string, model: string, reasoningEffort?: string): LlmProvider {
  return {
    id,
    async stream(messages: ChatMessage[], { signal, maxTokens, temperature }: StreamOptions) {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        signal,
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model, messages, stream: true, max_tokens: maxTokens, temperature, ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}) }),
      })
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
      return deltas(res.body, openAiDelta)
    },
  }
}

export function workersAi(ai: Ai, model: string): LlmProvider {
  return {
    id: 'workers-ai',
    async stream(messages: ChatMessage[], { maxTokens, temperature }: StreamOptions) {
      const out = (await ai.run(model as keyof AiModels, { messages, stream: true, max_tokens: maxTokens, temperature } as never)) as unknown
      if (!(out instanceof ReadableStream)) throw new Error('Workers AI did not return a stream')
      return deltas(out as ReadableStream<Uint8Array>, workersAiDelta)
    },
  }
}

/**
 * Builds the failover chain in LLM_PROVIDER_ORDER. Unconfigured, tier-excluded or (eval-mode only)
 * deliberately disabled providers are skipped and reported, so the FDE inspector shows why.
 */
export function buildProviders(env: Env, order: string[], excluded: readonly string[], disabled: readonly string[]) {
  const providers: LlmProvider[] = []
  const skipped: ProviderAttempt[] = []
  const skip = (provider: string, error: string) => skipped.push({ provider, ok: false, ms: 0, error })

  for (const id of order) {
    if (excluded.includes(id)) skip(id, 'excluded for this age tier')
    else if (disabled.includes(id)) skip(id, 'disabled by eval run')
    else if (id === 'groq') {
      if (env.GROQ_API_KEY && env.GROQ_BASE_URL && env.GROQ_MODEL) providers.push(openAiCompatible(id, env.GROQ_BASE_URL, env.GROQ_API_KEY, env.GROQ_MODEL, env.GROQ_REASONING_EFFORT))
      else skip(id, 'not configured')
    } else if (id === 'gemini') {
      if (env.GEMINI_API_KEY && env.GEMINI_BASE_URL && env.GEMINI_MODEL) providers.push(openAiCompatible(id, env.GEMINI_BASE_URL, env.GEMINI_API_KEY, env.GEMINI_MODEL))
      else skip(id, 'not configured')
    } else if (id === 'workers-ai') {
      if (env.AI && env.WORKERS_AI_MODEL) providers.push(workersAi(env.AI, env.WORKERS_AI_MODEL))
      else skip(id, 'not configured')
    } else skip(id, 'unknown provider id')
  }
  return { providers, skipped }
}
