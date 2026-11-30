import { describe, expect, it } from 'vitest'
import { sceneConfig } from '../config'
import { decodeView, encodeView, type ViewState } from './shareState'

describe('share links', () => {
  const view: ViewState = {
    pov: 'vantage',
    bodyId: 'mars',
    scaleMode: 'navigable',
    vantage: { kind: 'body', id: 'moon', elevationDeg: 12 },
    targetId: 'earth',
    fovDeg: 0.4,
    dateMs: Date.parse('2026-12-01T03:00:00Z'),
    rate: 3600,
  }

  it('round-trips a first-person telescope view', () => {
    expect(decodeView(encodeView(view))).toEqual(view)
  })

  it('accepts a leading # as in location.hash', () => {
    expect(decodeView(`#${encodeView(view)}`)?.vantage?.id).toBe('moon')
  })

  it('drops unknown ids field by field instead of rejecting the link', () => {
    const v = decodeView('v=orbital&b=vulcan&t=deathstar&s=true')
    expect(v?.bodyId).toBe(sceneConfig.camera.initialBodyId)
    expect(v?.targetId).toBeUndefined()
    expect(v?.scaleMode).toBe('true')
  })

  it('refuses to stand on the Sun and falls back to orbital', () => {
    expect(decodeView('v=vantage&vk=body&vid=sun')?.pov).toBe('orbital')
  })

  it('clamps zoom, dates and time rate from hand-edited links', () => {
    const v = decodeView('v=orbital&f=0.0000001&d=1066-10-14T00:00:00Z&r=99999999')
    expect(v?.fovDeg).toBe(sceneConfig.optics.minFovDeg)
    expect(v?.dateMs).toBe(Date.parse(sceneConfig.time.minDate))
    expect(Math.abs(v?.rate ?? 0)).toBeLessThanOrEqual(Math.max(...sceneConfig.time.ratePresets.map((p) => Math.abs(p.rate))))
  })

  it('keeps the rest of the link when one field is malformed', () => {
    const v = decodeView('v=orbital&b=mars&d=not-a-date&f=abc')
    expect(v?.bodyId).toBe('mars')
    expect(v?.dateMs).toBeUndefined()
    expect(v?.fovDeg).toBeUndefined()
  })

  it('carries a standing place for eclipse views and normalises it', () => {
    const v: ViewState = { pov: 'vantage', bodyId: 'earth', vantage: { kind: 'body', id: 'earth', latDeg: 65.2, lonDeg: -25.2 }, targetId: 'sun' }
    expect(decodeView(encodeView(v))?.vantage).toEqual(v.vantage)
    expect(decodeView('v=vantage&vk=body&vid=earth&la=95&lo=200')?.vantage).toMatchObject({ latDeg: 90, lonDeg: -160 })
  })

  it('round-trips an exoplanet landing looking at its host star', () => {
    const exo: ViewState = { pov: 'vantage', bodyId: 'sun', vantage: { kind: 'exoplanet', id: 'trappist-1e' }, targetId: 'vantage-star', fovDeg: 30 }
    expect(decodeView(encodeView(exo))).toEqual(exo)
  })

  it('an unknown exoplanet id falls back to the orbital view', () => {
    const v = decodeView('v=vantage&b=earth&vk=exoplanet&vid=kepler-9000b')
    expect(v?.vantage).toBeUndefined()
    expect(v?.pov).toBe('orbital')
  })

  it('ignores links that are not views', () => {
    expect(decodeView('')).toBeNull()
    expect(decodeView('#section-2')).toBeNull()
  })
})
