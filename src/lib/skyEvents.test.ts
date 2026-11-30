import { describe, expect, it } from 'vitest'
import { Body, HelioVector } from 'astronomy-engine'
import { eqjToScene } from './frames'
import { Quaternion, Vector3 } from 'three'
import { getBody, sceneConfig } from '../config'
import { sunlightFraction, sunVisibleFraction } from './eclipse'
import { bodyOrientation } from './ephemeris'
import { computeSkyEvents } from './skyEvents'
import { elevationOf, latLonToLocal, standingNormal } from './vantage'

const DEG = Math.PI / 180
const KM_PER_AU = 149_597_870.7

describe('eclipse overlap', () => {
  it('is 1 with no overlap, 0 at totality, and 1 - (r/R)^2 for an annulus', () => {
    expect(sunVisibleFraction(1, 0.5, 2)).toBe(1)
    expect(sunVisibleFraction(1, 1.05, 0)).toBe(0)
    expect(sunVisibleFraction(1, 0.9, 0)).toBeCloseTo(1 - 0.81, 9)
  })

  it('decreases smoothly as the discs slide together', () => {
    const f = [1.9, 1.5, 1, 0.5, 0.05].map((d) => sunVisibleFraction(1, 1, d))
    for (let i = 1; i < f.length; i++) expect(f[i] ?? 0).toBeLessThan(f[i - 1] ?? 1)
  })

  it('blacks out the Sun from the Moon at the 14 March 2025 total lunar eclipse', () => {
    const t = new Date('2025-03-14T06:58:00Z')
    const moon = HelioVector(Body.Moon, t)
    const earth = HelioVector(Body.Earth, t)
    const sunVec = [-moon.x, -moon.y, -moon.z].map((v) => v * KM_PER_AU)
    const earthVec = [earth.x - moon.x, earth.y - moon.y, earth.z - moon.z].map((v) => v * KM_PER_AU)
    expect(sunlightFraction(sunVec, 695_700, [{ vec: earthVec, radius: 6371 }])).toBe(0)
  })
})

describe('standing for eclipses', () => {
  it('raises target and Sun together when they share the sky', () => {
    const target = new Vector3(1, 0, 0)
    const sun = new Vector3(1, 0.02, 0).normalize()
    const n = standingNormal(target, sun, 30 * DEG, 6 * DEG, new Vector3(), 5 * DEG)
    expect(elevationOf(target, n) / DEG).toBeCloseTo(30, 6)
    expect(elevationOf(sun, n)).toBeGreaterThan(0)
  })

  it('maps latitude / longitude onto the body frame (north pole up, prime meridian on +X)', () => {
    expect(latLonToLocal(90, 0).y).toBeCloseTo(1, 12)
    expect(latLonToLocal(0, 0).x).toBeCloseTo(1, 12)
    expect(latLonToLocal(0, 90).z).toBeCloseTo(-1, 12)
  })

  it('places the Sun at its real altitude for a known place: 12 Aug 2026 eclipse, greatest eclipse point', () => {
    // Greatest eclipse: 65.2 N, 25.2 W at 17:46 UTC, Sun about 26 degrees up (published circumstances).
    const t = new Date('2026-08-12T17:46:00Z')
    const q = bodyOrientation(getBody('earth'), t, new Quaternion())
    const up = latLonToLocal(65.2, -25.2).applyQuaternion(q)
    const e = HelioVector(Body.Earth, t)
    const sun = new Vector3(...eqjToScene([-e.x, -e.y, -e.z])).normalize()
    expect(elevationOf(sun, up) / DEG).toBeCloseTo(26, -1)
  })
})

describe('sky events', () => {
  const events = computeSkyEvents(new Date('2026-11-25T00:00:00Z'))

  it('finds the February 2027 eclipses and the 2032 Mercury transit, soonest first', () => {
    const kinds = events.map((e) => e.kind)
    expect(kinds).toContain('lunar-eclipse')
    expect(kinds).toContain('solar-eclipse')
    expect(new Date(events.find((e) => e.kind === 'transit')?.dateMs ?? 0).toISOString().slice(0, 10)).toBe('2032-11-13')
    for (let i = 1; i < events.length; i++) expect(events[i]?.dateMs ?? 0).toBeGreaterThanOrEqual(events[i - 1]?.dateMs ?? 0)
  })

  it('never offers an event beyond the supported date range', () => {
    const late = computeSkyEvents(new Date('2099-06-01T00:00:00Z'))
    expect(late.every((e) => e.dateMs <= Date.parse(sceneConfig.time.maxDate))).toBe(true)
    expect(late.some((e) => e.kind === 'transit')).toBe(false)
  })
})
