import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { momentsConfig } from '../config'
import { SpacecraftDataSchema } from '../schemas/explore'
import { helioEclAu } from './observer'
import { readout } from './readout'
import { decodeView } from './shareState'

const tracks = SpacecraftDataSchema.parse(JSON.parse(readFileSync('public/data/spacecraft.json', 'utf8'))).craft

describe('moments', () => {
  it.each(momentsConfig.moments.map((m) => [m.id, m.view]))('%s decodes to a first-person view', (_id, view) => {
    const v = decodeView(view)
    expect(v?.pov).toBe('vantage')
    expect(v?.vantage).toBeDefined()
  })

  it('reproduces the Pale Blue Dot geometry: ~40 AU out, Earth hugging the Sun', () => {
    const v = decodeView(momentsConfig.moments.find((m) => m.id === 'pale-blue-dot')?.view ?? '')
    const date = new Date(v?.dateMs ?? 0)
    const voyager = helioEclAu('craft:voyager-1', date, tracks)
    if (!voyager) throw new Error('no Voyager 1 trajectory for 1990')
    expect(Math.hypot(...voyager)).toBeGreaterThan(39)
    expect(Math.hypot(...voyager)).toBeLessThan(42)
    const earth = readout('earth', voyager, date, tracks)
    // From d AU, a 1 AU orbit can never appear more than asin(1/d) from the Sun (~1.43 deg at 40 AU).
    const maxDeg = (Math.asin(1 / Math.hypot(...voyager)) * 180) / Math.PI
    expect(earth?.sunSeparationDeg).toBeGreaterThan(1)
    expect(earth?.sunSeparationDeg).toBeLessThanOrEqual(maxDeg)
  })
})
