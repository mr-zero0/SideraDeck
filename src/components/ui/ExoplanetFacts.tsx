import { KM_PER_AU } from 'astronomy-engine'
import { exoplanetsConfig, getExoplanet, rootBody } from '../../config'

const n = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 })
const DEG_PER_RAD = 180 / Math.PI
/** Angular diameter in degrees of a star of `radiusAu` seen from `distanceAu`. */
const discDeg = (radiusAu: number, distanceAu: number) => 2 * Math.asin(Math.min(1, radiusAu / distanceAu)) * DEG_PER_RAD
const SUN_FROM_EARTH_DEG = discDeg(rootBody.telemetry.radiusKm / KM_PER_AU, 1)

/** Archive facts first, then a clearly separate note on what is invented. */
export function ExoplanetFacts({ id }: { id: string }) {
  const ex = getExoplanet(id)
  if (!ex) return null
  const { host, planet } = ex
  const hostRadiusAu = (host.radiusSolar * rootBody.telemetry.radiusKm) / KM_PER_AU
  const hostSizeDeg = discDeg(hostRadiusAu, planet.semiMajorAu)
  const rows: [string, string][] = [
    ['Star', `${host.name}, ${n.format(host.teffK)} K`],
    ['Star in the sky', `${hostSizeDeg.toFixed(2)}° across (the Sun from Earth: ${SUN_FROM_EARTH_DEG.toFixed(2)}°)`],
    ['Orbit', `${n.format(planet.semiMajorAu)} AU, ${n.format(planet.periodDays)}-day year`],
    ['Radius', planet.radiusMeasured ? `${n.format(planet.radiusEarth)} × Earth` : `about ${n.format(planet.radiusEarth)} × Earth (model estimate, not measured)`],
    ['Mass', planet.massIsMinimum ? `at least ${n.format(planet.massEarth)} × Earth` : `${n.format(planet.massEarth)} × Earth`],
    ['Starlight received', `${Math.round(planet.insolationEarth * 100)}% of Earth's`],
    ['Equilibrium temperature', `${n.format(planet.eqTempK)} K`],
    ['Found', `${planet.discoveryYear}, ${planet.discoveryMethod.toLowerCase()}`],
  ]
  return (
    <div className="mt-3 border-t border-hairline pt-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="text-right font-mono text-ink tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[10px] text-ink-faint">
        Data:{' '}
        <a href={exoplanetsConfig.queryUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          NASA Exoplanet Archive
        </a>{' '}
        ·{' '}
        <a href={ex.reference.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {ex.reference.label}
        </a>
      </p>
      <p className="mt-2 rounded-panel border border-hairline-strong px-2 py-1.5 text-[11px] leading-snug text-ink-muted">
        <span className="font-mono text-micro uppercase text-ink">Illustrative</span> Ground and sky are an artist's guess. {ex.illustrative.note} Standing spot chosen so the Sun is up; the planet is assumed tidally locked.
      </p>
    </div>
  )
}
