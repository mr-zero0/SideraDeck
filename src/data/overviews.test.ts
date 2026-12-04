import { describe, expect, it } from 'vitest'
import { aiConfig, getBody, registry } from '../config'
import { extractNumbers, ungroundedNumbers } from '../shared/grounding'
import { getOverview } from './overviews'

const EMOJI = /\p{Extended_Pictographic}/u

describe('grounding checker', () => {
  it('reads scientific notation, thousands separators and ignores mission names across Unicode spaces and hyphens', () => {
    expect(extractNumbers('M = 1.898 × 10^27 kg, R = 71,492 km, Voyager 2', ['Voyager 2'])).toEqual([1.898e27, 71492])
    expect(extractNumbers('Voyager\u202f2 and Chandrayaan\u20113 flew past Voyager 20.', ['Voyager 2', 'Chandrayaan-3'])).toEqual([20])
  })

  it('parses Unicode superscript exponents, explicit + exponents, LaTeX braces, and narrow-space thousands separators', () => {
    expect(
      extractNumbers(
        'Earth 5.97 × 10²⁴ kg, Sun 1.9885 × 10³⁰ kg, Venus 4.87e+24 kg, Jupiter 1.898 \\times 10^{27} kg (R = 71\u202f492 km), Saturn 5.68 · 10⁺²⁶ kg, small 1.5 × 10⁻³ m.',
      ),
    ).toEqual([5.97e24, 1.9885e30, 4.87e24, 1.898e27, 71492, 5.68e26, 1.5e-3])
  })

  it('does not treat unit superscripts, unit caret/plain exponents, chemical formulas, or plain multiplication as exponents', () => {
    expect(extractNumbers('Gravity is 9.8 m/s², 23.1 m/s^2, or 8.7 m/s2. Thick CO2, H2O, CH4, and 5 × 100 at 464 °C.')).toEqual([9.8, 23.1, 8.7, 5, 100, 464])
  })

  it('accepts superscript masses against registry telemetry', () => {
    expect(ungroundedNumbers('Earth mass is 5.97 × 10²⁴ kg, Sun is 1.9885 × 10³⁰ kg.', getBody('earth'))).toEqual([1.9885e30])
    expect(ungroundedNumbers('Earth mass is 5.97 × 10²⁴ kg and radius is 6,378.1 km.', getBody('earth'))).toEqual([])
    expect(ungroundedNumbers('Jupiter mass is 1.898 × 10²⁷ kg and radius is 71\u202f492 km.', getBody('jupiter'))).toEqual([])
  })
})

describe('static overviews', () => {
  for (const body of registry.bodies) {
    for (const tier of aiConfig.tiers) {
      const label = `${body.id}/${tier.id}`
      it(`${label} exists, is grounded and slop-free`, () => {
        const o = getOverview(body.id, tier.id)
        expect(o, label).toBeDefined()
        if (!o) return
        const all = [o.text, ...o.followups].join('\n')
        expect(ungroundedNumbers(o.text, body), `${label} ungrounded numbers`).toEqual([])
        expect(EMOJI.test(all), `${label} emoji`).toBe(false)
        for (const phrase of aiConfig.bannedPhrases) expect(all.toLowerCase(), label).not.toContain(phrase)
        for (const s of o.text.split(/(?<=[.!?])\s+/)) {
          // Symbols such as "=" and "×" are not words.
          const words = s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w))
          expect(words.length, `${label}: "${s}"`).toBeLessThanOrEqual(tier.maxWordsPerSentence)
        }
      })
    }
  }
})
