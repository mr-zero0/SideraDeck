import { Body, NextLunarEclipse, SearchGlobalSolarEclipse, SearchLunarEclipse, SearchRelativeLongitude, SearchTransit, NextGlobalSolarEclipse } from 'astronomy-engine'
import { sceneConfig } from '../config'
import type { ViewState } from './shareState'

export type SkyEventKind = 'lunar-eclipse' | 'solar-eclipse' | 'transit' | 'opposition'

export type SkyEvent = { id: string; kind: SkyEventKind; title: string; detail: string; dateMs: number; view: ViewState }

const MAX_MS = Date.parse(sceneConfig.time.maxDate)
const { events: cfg } = sceneConfig
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function lunarEclipses(from: Date, n: number): SkyEvent[] {
  const out: SkyEvent[] = []
  let e = SearchLunarEclipse(from)
  for (let i = 0; i < n; i++) {
    const t = e.peak.date.getTime()
    out.push({
      id: `lunar-${t}`,
      kind: 'lunar-eclipse',
      title: `${cap(e.kind)} lunar eclipse, seen from the Moon`,
      detail: 'Earth passes in front of the Sun. Its atmosphere glows as a ring of every sunrise and sunset on Earth at once.',
      dateMs: t,
      // Near-side equator, east of the sub-Earth point, so Earth stands well above the horizon.
      view: { pov: 'vantage', bodyId: 'moon', vantage: { kind: 'body', id: 'moon', latDeg: 0, lonDeg: cfg.lunarEclipseLonDeg }, targetId: 'earth', fovDeg: cfg.eclipseFovDeg, dateMs: t, rate: 1 },
    })
    e = NextLunarEclipse(e.peak)
  }
  return out
}

function solarEclipses(from: Date, n: number): SkyEvent[] {
  const out: SkyEvent[] = []
  let e = SearchGlobalSolarEclipse(from)
  for (let i = 0; i < n; i++) {
    const t = e.peak.date.getTime()
    const where = e.latitude !== undefined && e.longitude !== undefined ? { latDeg: e.latitude, lonDeg: e.longitude } : {}
    out.push({
      id: `solar-${t}`,
      kind: 'solar-eclipse',
      title: `${cap(e.kind)} solar eclipse`,
      detail: where.latDeg !== undefined ? `From the point of greatest eclipse, ${where.latDeg.toFixed(1)}°, ${where.lonDeg.toFixed(1)}°.` : 'Partial only: the Moon’s shadow misses Earth’s surface.',
      dateMs: t,
      view: { pov: 'vantage', bodyId: 'earth', vantage: { kind: 'body', id: 'earth', ...where }, targetId: 'sun', fovDeg: cfg.eclipseFovDeg, dateMs: t, rate: 1 },
    })
    e = NextGlobalSolarEclipse(e.peak)
  }
  return out
}

function mercuryTransit(from: Date): SkyEvent[] {
  const tr = SearchTransit(Body.Mercury, from)
  const t = tr.peak.date.getTime()
  return [
    {
      id: `transit-${t}`,
      kind: 'transit',
      title: 'Transit of Mercury',
      detail: 'Mercury crosses the Sun as a tiny black dot. Use the telescope.',
      dateMs: t,
      view: { pov: 'vantage', bodyId: 'earth', vantage: { kind: 'body', id: 'earth', elevationDeg: cfg.transitSunElevationDeg }, targetId: 'sun', fovDeg: cfg.transitFovDeg, dateMs: t, rate: 1 },
    },
  ]
}

function oppositions(from: Date): SkyEvent[] {
  const bodies: [Body, string][] = [
    [Body.Mars, 'mars'],
    [Body.Jupiter, 'jupiter'],
    [Body.Saturn, 'saturn'],
  ]
  return bodies.map(([b, id]) => {
    const t = SearchRelativeLongitude(b, 180, from).date.getTime()
    const name = cap(id)
    return {
      id: `opposition-${id}-${t}`,
      kind: 'opposition' as const,
      title: `${name} at opposition`,
      detail: `${name} is opposite the Sun: closest, brightest and up all night.`,
      dateMs: t,
      view: { pov: 'vantage', bodyId: 'earth', vantage: { kind: 'body', id: 'earth' }, targetId: id, fovDeg: cfg.oppositionFovDeg, dateMs: t, rate: 1 },
    }
  })
}

/** Upcoming sky events after `from`, soonest first, limited to the app's supported date range. */
export function computeSkyEvents(from: Date): SkyEvent[] {
  return [...lunarEclipses(from, cfg.eclipsesEach), ...solarEclipses(from, cfg.eclipsesEach), ...mercuryTransit(from), ...oppositions(from)]
    .filter((e) => e.dateMs <= MAX_MS)
    .sort((a, b) => a.dateMs - b.dateMs)
}
