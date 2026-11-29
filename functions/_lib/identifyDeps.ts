import { sceneConfig, spacecraftConfig } from '../../src/config'
import { SpacecraftDataSchema } from '../../src/schemas/explore'
import type { IdentifyDeps, StarLookup } from '../../src/shared/identify'
import { StarCatalogSchema } from '../../src/lib/starfield'

let cached: Promise<IdentifyDeps> | null = null

/**
 * Spacecraft trajectories and the star catalog, read from the site's own static assets once per
 * isolate (the same files the browser uses, so both sides compute identical facts).
 */
export function identifyDeps(requestUrl: string): Promise<IdentifyDeps> {
  cached ??= (async () => {
    const get = async (path: string) => {
      const res = await fetch(new URL(path, requestUrl))
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
      return res.json()
    }
    const [craft, catalog] = await Promise.all([get(spacecraftConfig.dataUrl), get(sceneConfig.starfield.dataUrl)])
    const tracks = SpacecraftDataSchema.parse(craft).craft
    const { names, stars } = StarCatalogSchema.parse(catalog)
    const star: StarLookup = (name) => {
      const i = names[name]
      if (i === undefined) return null
      const o = i * 5
      return { pc: [stars[o] ?? 0, stars[o + 1] ?? 0, stars[o + 2] ?? 0], absMag: stars[o + 3] ?? 0, ci: stars[o + 4] ?? 0 }
    }
    return { tracks, star }
  })().catch((e: unknown) => {
    cached = null
    throw e
  })
  return cached
}
