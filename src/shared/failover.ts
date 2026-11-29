import type { ChatMessage, ProviderAttempt } from './ask'

export type StreamOptions = { signal: AbortSignal; maxTokens: number; temperature: number }

/** A provider resolves once its HTTP stream is open, then yields text deltas. */
export type LlmProvider = {
  id: string
  stream: (messages: ChatMessage[], opts: StreamOptions) => Promise<AsyncIterable<string>>
}

export type FailoverResult = {
  provider: string
  first: string
  rest: AsyncIterator<string>
  ttftMs: number
  attempts: ProviderAttempt[]
}

export class AllProvidersFailed extends Error {
  constructor(readonly attempts: ProviderAttempt[]) {
    super(`All LLM providers failed: ${attempts.map((a) => `${a.provider} (${a.error ?? 'unknown'})`).join(', ')}`)
  }
}

/**
 * Tries providers in order. A provider counts as healthy once it delivers its first non-empty token
 * within `ttftTimeoutMs`; after that the stream is committed (no mid-answer switching).
 */
export async function streamWithFailover(
  providers: readonly LlmProvider[],
  messages: ChatMessage[],
  opts: { ttftTimeoutMs: number; maxTokens: number; temperature: number; now?: () => number },
): Promise<FailoverResult> {
  const now = opts.now ?? (() => Date.now())
  const attempts: ProviderAttempt[] = []
  const t0 = now()

  for (const p of providers) {
    const started = now()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error(`no first token within ${opts.ttftTimeoutMs} ms`)), opts.ttftTimeoutMs)
    try {
      const iterable = await p.stream(messages, { signal: controller.signal, maxTokens: opts.maxTokens, temperature: opts.temperature })
      const it = iterable[Symbol.asyncIterator]()
      let first = ''
      while (!first) {
        const r = await raceAbort(it.next(), controller.signal)
        if (r.done) throw new Error('stream ended before any text')
        first = r.value
      }
      clearTimeout(timer)
      attempts.push({ provider: p.id, ok: true, ms: now() - started })
      return { provider: p.id, first, rest: it, ttftMs: now() - t0, attempts }
    } catch (e) {
      clearTimeout(timer)
      controller.abort()
      const reason = controller.signal.reason instanceof Error && controller.signal.reason.message.startsWith('no first') ? controller.signal.reason : e
      attempts.push({ provider: p.id, ok: false, ms: now() - started, error: reason instanceof Error ? reason.message : String(reason) })
    }
  }
  throw new AllProvidersFailed(attempts)
}

function raceAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    signal.addEventListener('abort', onAbort, { once: true })
    p.then(
      (v) => {
        signal.removeEventListener('abort', onAbort)
        resolve(v)
      },
      (e: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(e)
      },
    )
  })
}
