import { z } from 'zod'

/** Bindings and vars from wrangler.toml / Pages settings. Secrets come from `.dev.vars` locally. */
export type Env = {
  AI?: Ai
  LLM_PROVIDER_ORDER?: string
  LLM_TTFT_TIMEOUT_MS?: string
  GROQ_BASE_URL?: string
  GROQ_MODEL?: string
  GROQ_REASONING_EFFORT?: string
  GROQ_API_KEY?: string
  GEMINI_BASE_URL?: string
  GEMINI_MODEL?: string
  GEMINI_API_KEY?: string
  WORKERS_AI_MODEL?: string
  QA_CACHE_TTL_S?: string
  NASA_API_BASE?: string
  NASA_IMAGES_BASE?: string
  NASA_API_KEY?: string
  NASA_CACHE_TTL_S?: string
  EVAL_MODE?: string
}

const csv = z.string().transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean))
const int = z.coerce.number().int().positive()

export const AskEnvSchema = z.object({
  LLM_PROVIDER_ORDER: csv,
  LLM_TTFT_TIMEOUT_MS: int,
  QA_CACHE_TTL_S: int,
  EVAL_MODE: z.enum(['0', '1']).default('0'),
})

export const NasaEnvSchema = z.object({
  NASA_API_BASE: z.url(),
  NASA_IMAGES_BASE: z.url(),
  NASA_API_KEY: z.string().min(1),
  NASA_CACHE_TTL_S: int,
})

/** Fails loudly with the variable names, never the values (they may be secrets). */
export function parseEnv<T extends z.ZodType>(schema: T, env: Env): z.infer<T> {
  const r = schema.safeParse(env)
  if (!r.success) throw new Error(`Missing or invalid env: ${r.error.issues.map((i) => i.path.join('.')).join(', ')}`)
  return r.data
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
