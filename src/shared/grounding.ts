import type { CelestialBody } from '../schemas/celestial'

// "1.898 × 10^27", "5.97 × 10²⁴", "5.68e+26", "6,378.1", "-65", "0.034"
const THOUSANDS_SEP = /[\u00a0\u202f\u2009,]/g
const IGNORE_SEP = /[\s\u00a0\u202f\u2009\u2010-\u2015-]+/g
const CHEM_FORMULA = /\b(?:CO2|H2O|CH4|SO2|NO2|N2O|NH3|O2|N2|H2)\b/g
const NUMBER =
  /((?:\d{1,3}(?:[,\u00a0\u202f\u2009]\d{3})+(?!\d)|\d+)(?:\.\d+)?)(?:\s*(?:[×x*·]|\\times)\s*10(?:\^?\s*([+−⁺⁻-]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)|\s*\^\s*(?:\{\s*([+−-]?\d+)\s*\}|([+−-]?\d+)))|e([+−-]?\d+))?/gi

const EXP_CHARS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '−': '-',
}

function normalizeExponent(exp: string): string {
  return exp.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻−]/g, (ch) => EXP_CHARS[ch] ?? ch)
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function stripIgnoredNames(text: string, ignoreNames: readonly string[]): string {
  // Strip unit exponents (m/s^2, s^-1, m/s2) and chemical formula subscripts (CO2, H2O, CH4) so they are not parsed as numeric claims.
  let t = text
    .replace(/([a-zA-Z°])\^\s*(?:\{\s*[+−-]?\d+\s*\}|[+−-]?\d+)/g, '$1')
    .replace(/(^|[^a-zA-Z0-9])(m\/s|km\/s|[ckm]?m|s)[23](?!\d)/g, '$1$2')
    .replace(CHEM_FORMULA, (m) => m.replace(/\d+/g, ''))
  for (const name of ignoreNames) {
    const parts = name.split(IGNORE_SEP).filter(Boolean).map(escapeRegex)
    if (!parts.length) continue
    t = t.replace(new RegExp(`${parts.join('[\\s\\u00a0\\u202f\\u2009\\u2010-\\u2015-]+')}(?!\\d)`, 'g'), ' ')
  }
  return t
}

/** Numbers stated in text. Mission names (e.g. "Voyager 2") are removed first: they are names, not claims. */
export function extractNumbers(text: string, ignoreNames: readonly string[] = []): number[] {
  const t = stripIgnoredNames(text, ignoreNames)
  const out: number[] = []
  for (const m of t.matchAll(NUMBER)) {
    const mantissa = (m[1] ?? '').replace(THOUSANDS_SEP, '')
    const exp = m[2] ?? m[3] ?? m[4] ?? m[5]
    out.push(exp === undefined ? Number(mantissa) : Number(`${mantissa}e${normalizeExponent(exp)}`))
  }
  return out
}

/** Every numeric value the registry verifies for a body (absolute values: text says "minus 65"). */
export function verifiedNumbers(body: CelestialBody): number[] {
  return Object.values(body.telemetry)
    .filter((v): v is number => typeof v === 'number')
    .map(Math.abs)
}

/** Relative tolerance for rounding in prose ("5.97e24" vs 5.97e24). */
export const GROUNDING_TOLERANCE = 0.005

export function ungroundedNumbers(text: string, body: CelestialBody): number[] {
  return ungroundedAgainst(text, verifiedNumbers(body), body.missions)
}

/**
 * Ways a person rounds a computed fact in prose: 10.3 minutes -> "10 minutes", 1.242 AU -> "1.2 AU".
 * Accepting these keeps correct answers about computed facts (identify) from failing as hallucinated.
 */
export function groundingVariants(v: number): number[] {
  const a = Math.abs(v)
  return [a, Math.round(a), Number(a.toFixed(1)), Number(a.toFixed(2)), Number(a.toPrecision(2)), Number(a.toPrecision(3))]
}

/** Numbers in `text` that match none of the verified values (or their roundings). */
export function ungroundedAgainst(text: string, verified: readonly number[], ignoreNames: readonly string[] = []): number[] {
  const all = verified.flatMap(groundingVariants)
  return extractNumbers(text, ignoreNames).filter((n) => !all.some((v) => (v === 0 ? n === 0 : Math.abs(n - v) / Math.abs(v) <= GROUNDING_TOLERANCE)))
}

/** Every number inside a facts object (as echoed in the SSE meta event). */
export const numbersIn = (facts: Record<string, unknown>): number[] => Object.values(facts).filter((v): v is number => typeof v === 'number')
