import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SpacecraftDataSchema } from '../schemas/explore'
import { ungroundedAgainst, numbersIn } from './grounding'
import { identifyFacts, type StarLookup } from './identify'

const tracks = SpacecraftDataSchema.parse(JSON.parse(readFileSync('public/data/spacecraft.json', 'utf8'))).craft
const catalog = JSON.parse(readFileSync('public/data/hyg_stars.json', 'utf8')) as { names: Record<string, number>; stars: number[] }
const star: StarLookup = (name) => {
  const i = catalog.names[name]
  if (i === undefined) return null
  const s = catalog.stars.slice(i * 5, i * 5 + 5)
  return { pc: [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0], absMag: s[3] ?? 0, ci: s[4] ?? 0 }
}
const deps = { tracks, star }
const dateIso = '2026-11-25T10:30:00.000Z'

describe('identify facts', () => {
  it('describes Earth from Mars with distance, light time, magnitude and phase', () => {
    const f = identifyFacts({ observer: { kind: 'body', id: 'mars' }, target: { kind: 'body', id: 'earth' }, dateIso }, deps)
    expect(f?.subject).toBe('Earth')
    expect(f?.facts.distance_au).toBeCloseTo(1.24, 1)
    expect(f?.facts.light_time_minutes).toBeGreaterThan(9)
    expect(f?.facts.illuminated_percent).toBeGreaterThan(30)
  })

  it('gives Sirius in light years with its real apparent magnitude from Earth', () => {
    const f = identifyFacts({ observer: { kind: 'body', id: 'earth' }, target: { kind: 'star', id: 'Sirius' }, dateIso }, deps)
    expect(f?.facts.distance_light_years).toBeCloseTo(8.6, 1)
    expect(f?.facts.apparent_magnitude).toBeCloseTo(-1.4, 1)
  })

  it('recomputes a star from another star: the Sun from Alpha Centauri is magnitude ~0.5', () => {
    const f = identifyFacts({ observer: { kind: 'star', id: 'alpha-centauri-a' }, target: { kind: 'star', id: 'Sol' }, dateIso }, deps)
    expect(f?.facts.apparent_magnitude).toBeCloseTo(0.5, 0)
    expect(f?.facts.light_time_years).toBeCloseTo(4.3, 1)
  })

  it('dates the light in the form prose uses, and keeps event names out of the number check', () => {
    const f = identifyFacts({ observer: { kind: 'body', id: 'earth' }, target: { kind: 'star', id: 'Sirius' }, dateIso }, deps)
    expect(f?.facts.light_left_year_ce).toBe(2018)
    expect(f?.facts.earth_event_year_ce).toBe(2015)
    const verified = Object.values(f?.facts ?? {}).filter((v): v is number => typeof v === 'number')
    const names = Object.values(f?.facts ?? {}).filter((v): v is string => typeof v === 'string')
    expect(ungroundedAgainst('Its light left in 2018, three years after the first direct detection of gravitational waves in 2015.', verified, names)).toEqual([])
  })

  it('from TRAPPIST-1e the Sun is a faint star 40 light years away', () => {
    const f = identifyFacts({ observer: { kind: 'exoplanet', id: 'trappist-1e' }, target: { kind: 'star', id: 'Sol' }, dateIso }, deps)
    expect(f?.observer).toBe('On TRAPPIST-1e')
    expect(f?.facts.light_time_years).toBeCloseTo(40.5, 0)
    expect(f?.facts.apparent_magnitude).toBeCloseTo(5.3, 1)
  })

  it('rejects unknown ids instead of inventing facts', () => {
    expect(identifyFacts({ observer: { kind: 'body', id: 'vulcan' }, target: { kind: 'body', id: 'earth' }, dateIso }, deps)).toBeNull()
    expect(identifyFacts({ observer: { kind: 'body', id: 'earth' }, target: { kind: 'star', id: 'Krypton' }, dateIso }, deps)).toBeNull()
  })
})

describe('grounding against computed facts', () => {
  it('accepts natural roundings of a computed fact and flags invented numbers', () => {
    const facts = { light_time_minutes: 10.3, distance_au: 1.242 }
    expect(ungroundedAgainst('Light takes about 10 minutes to cross 1.2 AU.', numbersIn(facts))).toEqual([])
    expect(ungroundedAgainst('It is 7 billion km away.', numbersIn(facts))).toEqual([7])
  })
})
