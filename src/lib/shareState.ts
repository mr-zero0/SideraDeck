import { z } from 'zod'
import { getCraft, getExoplanet, getStarVantage, registry, sceneConfig } from '../config'
import type { Pov, ScaleJumpLevel, ScaleMode } from '../schemas/scene'
import type { Vantage } from '../store/useSpaceStore'
import { clampSimMs } from './simClock'

/** Everything needed to reproduce a view. Serialised into the URL hash. */
export type ViewState = {
  pov: Pov
  bodyId: string
  scaleMode?: ScaleMode
  level?: ScaleJumpLevel
  vantage?: Vantage
  targetId?: string
  fovDeg?: number
  dateMs?: number
  rate?: number
}

const VANTAGE_STAR_TARGET = 'vantage-star'
const MAX_RATE = Math.max(...sceneConfig.time.ratePresets.map((p) => Math.abs(p.rate)))
const num = z.coerce.number().refine(Number.isFinite)

// Short keys keep shared links readable. Every field is optional and validated on its own.
const ParamsSchema = z.object({
  v: z.enum(['orbital', 'vantage', 'scaleJump']).optional().catch(undefined),
  b: z.string().optional().catch(undefined),
  s: z.enum(['navigable', 'true']).optional().catch(undefined),
  l: z.enum(['planetary', 'solar', 'galactic', 'localGroup']).optional().catch(undefined),
  vk: z.enum(['body', 'star', 'craft', 'exoplanet']).optional().catch(undefined),
  vid: z.string().optional().catch(undefined),
  el: num.optional().catch(undefined),
  la: num.optional().catch(undefined),
  lo: num.optional().catch(undefined),
  t: z.string().optional().catch(undefined),
  f: num.optional().catch(undefined),
  d: z.iso.datetime().optional().catch(undefined),
  r: num.optional().catch(undefined),
})

const isBody = (id: string) => registry.bodies.some((b) => b.id === id)
const isCraftKey = (id: string) => id.startsWith('craft:') && Boolean(getCraft(id.slice('craft:'.length)))

/** Extra vantage kinds registered by later features (exoplanets) can validate their ids here. */
export const vantageValidators: Record<string, (id: string) => boolean> = {
  body: (id) => isBody(id) && registry.bodies.find((b) => b.id === id)?.kind !== 'star',
  star: (id) => Boolean(getStarVantage(id)),
  craft: (id) => Boolean(getCraft(id)),
  exoplanet: (id) => Boolean(getExoplanet(id)),
}

export function encodeView(view: ViewState): string {
  const p = new URLSearchParams()
  p.set('v', view.pov)
  p.set('b', view.bodyId)
  if (view.scaleMode) p.set('s', view.scaleMode)
  if (view.level) p.set('l', view.level)
  if (view.vantage) {
    p.set('vk', view.vantage.kind)
    p.set('vid', view.vantage.id)
    if (view.vantage.elevationDeg !== undefined) p.set('el', view.vantage.elevationDeg.toFixed(1))
    if (view.vantage.latDeg !== undefined && view.vantage.lonDeg !== undefined) {
      p.set('la', view.vantage.latDeg.toFixed(2))
      p.set('lo', view.vantage.lonDeg.toFixed(2))
    }
  }
  if (view.targetId) p.set('t', view.targetId)
  if (view.fovDeg !== undefined) p.set('f', view.fovDeg.toPrecision(4))
  if (view.dateMs !== undefined) p.set('d', new Date(view.dateMs).toISOString())
  if (view.rate !== undefined) p.set('r', String(view.rate))
  return p.toString()
}

/** Parses a shared link. Unknown or invalid fields are dropped individually, numbers are clamped. */
export function decodeView(hash: string): ViewState | null {
  const raw = Object.fromEntries(new URLSearchParams(hash.replace(/^#/, '')))
  const r = ParamsSchema.safeParse(raw)
  if (!r.success || !r.data.v) return null
  const p = r.data
  const view: ViewState = { pov: p.v ?? 'orbital', bodyId: p.b && isBody(p.b) ? p.b : sceneConfig.camera.initialBodyId }
  if (p.s) view.scaleMode = p.s
  if (p.l) view.level = p.l
  if (p.vk && p.vid && vantageValidators[p.vk]?.(p.vid)) {
    view.vantage = {
      kind: p.vk,
      id: p.vid,
      ...(p.el !== undefined ? { elevationDeg: Math.min(89, Math.max(1, p.el)) } : {}),
      // Latitude and longitude only make sense together; wrap longitude into -180..180.
      ...(p.la !== undefined && p.lo !== undefined ? { latDeg: Math.min(90, Math.max(-90, p.la)), lonDeg: Math.abs(p.lo) <= 180 ? p.lo : ((((p.lo + 180) % 360) + 360) % 360) - 180 } : {}),
    }
  }
  if (p.t && (isBody(p.t) || isCraftKey(p.t) || p.t === VANTAGE_STAR_TARGET)) view.targetId = p.t
  if (p.f !== undefined) view.fovDeg = Math.min(sceneConfig.optics.maxFovDeg, Math.max(sceneConfig.optics.minFovDeg, p.f))
  if (p.d) view.dateMs = clampSimMs(Date.parse(p.d))
  if (p.r !== undefined) view.rate = Math.min(MAX_RATE, Math.max(-MAX_RATE, p.r))
  if (view.pov === 'vantage' && !view.vantage) view.pov = 'orbital'
  return view
}

