import { z } from 'zod'
import type { AiConfig, AgeTier } from '../schemas/ai'
import type { CelestialBody } from '../schemas/celestial'
import { IdentifySchema } from './identify'

export const AskRequestSchema = z.object({
  question: z.string().trim().min(1),
  selectedBodyId: z.string().min(1),
  activePov: z.enum(['orbital', 'vantage', 'scaleJump']),
  ageTierId: z.string().min(1),
  /** "What am I looking at?": ids only; the server recomputes every fact. */
  identify: IdentifySchema.optional(),
})
export type AskRequest = z.infer<typeof AskRequestSchema>

export type ProviderAttempt = { provider: string; ok: boolean; ms: number; error?: string }

/** SSE events the /api/ask endpoint emits, in order: meta, token*, done | error. */
export type AskMeta = {
  provider: string
  cache: 'hit' | 'miss'
  ttftMs: number
  attempts: ProviderAttempt[]
  injected: unknown
}
export type AskDone = { followups: string[] }

export const FOLLOWUP_MARKER = 'FOLLOWUPS:'

/** The grounding data sent to the model: registry telemetry only, never client-supplied numbers. */
export function verifiedTelemetry(body: CelestialBody) {
  return { name: body.name, kind: body.kind, ...body.telemetry, sourceKeys: undefined, missions: body.missions }
}

const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars[k] ?? ''))

export type ChatMessage = { role: 'system' | 'user'; content: string }

/** What the answer is about and the only numbers it may use (registry telemetry or server-computed facts). */
export type Subject = { name: string; data: unknown }

export function buildMessages(cfg: AiConfig, tier: AgeTier, subject: Subject, pov: AskRequest['activePov'], question: string): ChatMessage[] {
  const system = fill(cfg.promptTemplates.system, {
    tierLabel: tier.label,
    tierAges: tier.ages,
    tierStyle: tier.style,
    maxWordsPerSentence: tier.maxWordsPerSentence,
    followupMarker: FOLLOWUP_MARKER,
    maxAnswerSentences: cfg.limits.maxAnswerSentences,
    bannedPhrases: cfg.bannedPhrases.join(', '),
  })
  const context = fill(cfg.promptTemplates.context, {
    bodyName: subject.name,
    activePov: pov,
    telemetryJson: JSON.stringify(subject.data),
  })
  return [
    { role: 'system', content: system },
    { role: 'user', content: `${context}\n\nQUESTION: ${question}` },
  ]
}

/** Splits the model's answer from its trailing follow-up questions. Tolerates a partial stream. */
export function splitFollowups(text: string): { answer: string; followups: string[] } {
  const i = text.indexOf(FOLLOWUP_MARKER)
  if (i < 0) return { answer: text.trim(), followups: [] }
  const followups = text
    .slice(i + FOLLOWUP_MARKER.length)
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter((l) => l.length > 0)
    .slice(0, 3)
  return { answer: text.slice(0, i).trim(), followups }
}

/** Same question, body and tier must hit the same cache entry regardless of case and spacing. */
export const normalizeQuestion = (q: string) =>
  q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

export async function sha256Hex(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function cacheKey(req: AskRequest, version: number | string): Promise<string> {
  // Identify answers depend on where you stand and when: key by observer, target and the hour.
  const id = req.identify
  const where = id ? `|${id.observer.kind}:${id.observer.id}>${id.target.kind}:${id.target.id}@${id.dateIso.slice(0, 13)}` : ''
  return sha256Hex(`v${version}|${req.selectedBodyId}|${req.ageTierId}|${normalizeQuestion(req.question)}${where}`)
}
