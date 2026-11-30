import { create } from 'zustand'
import { splitFollowups, type AskDone, type AskMeta, type AskRequest, type ProviderAttempt } from '../shared/ask'
import { readSse } from '../shared/sse'

export type Turn = {
  id: number
  question: string
  bodyId: string
  /** Raw streamed text; the follow-up block is split off for display. */
  raw: string
  followups: string[]
  status: 'streaming' | 'done' | 'error'
  error?: string
}

type AskState = {
  turns: Turn[]
  lastMeta: AskMeta | null
  lastAttempts: ProviderAttempt[]
  /** Browser-measured: request sent -> first token rendered (includes network). */
  clientTtftMs: number | null
  ask: (req: AskRequest) => Promise<void>
  cancel: () => void
  clear: () => void
}

let controller: AbortController | null = null
let nextId = 1

export const useAskStore = create<AskState>()((set, get) => {
  const patch = (id: number, p: Partial<Turn>) => set({ turns: get().turns.map((t) => (t.id === id ? { ...t, ...p } : t)) })

  return {
    turns: [],
    lastMeta: null,
    lastAttempts: [],
    clientTtftMs: null,
    cancel: () => controller?.abort(),
    clear: () => set({ turns: [] }),
    ask: async (req) => {
      controller?.abort()
      controller = new AbortController()
      const id = nextId++
      set({ turns: [...get().turns, { id, question: req.question, bodyId: req.selectedBodyId, raw: '', followups: [], status: 'streaming' }], clientTtftMs: null })
      const t0 = performance.now()
      try {
        const res = await fetch('/api/ask', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(req),
          signal: controller.signal,
        })
        if (!res.ok || !res.body) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null
          throw new Error(body?.error ?? `The guide is unavailable (HTTP ${res.status}).`)
        }
        let raw = ''
        for await (const m of readSse(res.body)) {
          if (m.event === 'meta') {
            const meta = JSON.parse(m.data) as AskMeta
            set({ lastMeta: meta, lastAttempts: meta.attempts })
          } else if (m.event === 'token') {
            if (get().clientTtftMs === null) set({ clientTtftMs: performance.now() - t0 })
            raw += (JSON.parse(m.data) as { t: string }).t
            patch(id, { raw })
          } else if (m.event === 'done') {
            const done = JSON.parse(m.data) as AskDone
            patch(id, { status: 'done', followups: done.followups.length ? done.followups : splitFollowups(raw).followups })
          } else if (m.event === 'error') {
            const e = JSON.parse(m.data) as { message: string; attempts: ProviderAttempt[] }
            set({ lastAttempts: e.attempts })
            patch(id, { status: 'error', error: e.message })
          }
        }
        if (get().turns.find((t) => t.id === id)?.status === 'streaming') patch(id, { status: 'done' })
      } catch (e) {
        const aborted = e instanceof DOMException && e.name === 'AbortError'
        patch(id, { status: aborted ? 'done' : 'error', ...(aborted ? {} : { error: e instanceof Error ? e.message : 'The guide is unavailable.' }) })
      }
    },
  }
})
