import { getBody } from '../../config'
import { computeLiveTelemetry } from '../../lib/liveTelemetry'
import { fmt1, fmtSci, formatDistance, formatDuration, formatSimDate } from '../../lib/format'
import { usePolled } from '../../hooks/usePolled'
import { simDateNow, useSpaceStore } from '../../store/useSpaceStore'
import { SpotlightCard } from './primitives/SpotlightCard'

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-xs">
      {rows.map(([k, val]) => (
        <div key={k} className="contents">
          <dt className="text-ink-muted">{k}</dt>
          <dd className="text-right font-mono text-ink tabular-nums">{val}</dd>
        </div>
      ))}
    </dl>
  )
}

export function TelemetryPanel() {
  const id = useSpaceStore((s) => s.selectedBodyId)
  const body = getBody(id)
  const t = body.telemetry
  const live = usePolled(() => {
    const date = simDateNow()
    return { date, ...computeLiveTelemetry(body, date) }
  }, [body])

  const fixed: [string, string][] = [
    ['Mean radius', `${fmt1(t.radiusKm)} km`],
    ['Mass', `${fmtSci(t.massKg)} kg`],
    ['Surface gravity', `${fmt1(t.surfaceGravityMs2)} m/s²`],
    ['Escape velocity', `${fmt1(t.escapeVelocityKms)} km/s`],
    ['Rotation period', `${fmt1(Math.abs(t.siderealRotationHours))} h${t.siderealRotationHours < 0 ? ' (retrograde)' : ''}`],
    ['Orbital period', t.orbitalPeriodDays === null ? '—' : `${fmt1(t.orbitalPeriodDays)} d`],
    ['Mean temperature', `${fmt1(t.meanTemperatureC)} °C`],
    ['Axial tilt', `${fmt1(t.axialTiltDeg)}°`],
  ]
  const liveRows: [string, string][] = [
    ['From Sun', body.kind === 'star' ? '—' : formatDistance(live.distanceFromSunKm)],
    ['From Earth', live.distanceFromEarthKm === null ? '—' : formatDistance(live.distanceFromEarthKm)],
    ['Light time from Earth', live.lightTimeFromEarthS === null ? '—' : formatDuration(live.lightTimeFromEarthS)],
    ['Heliocentric speed', body.kind === 'star' ? '—' : `${fmt1(live.heliocentricSpeedKms)} km/s`],
  ]

  return (
    <SpotlightCard aria-labelledby="telemetry-title" className="pointer-events-auto w-full max-w-76 p-4">
      <p className="font-mono text-micro uppercase text-ink-faint">{body.kind}</p>
      <h2 id="telemetry-title" className="mt-0.5 text-xl font-semibold text-ink">
        {body.name}
      </h2>

      <h3 className="mt-3 mb-1.5 font-mono text-micro uppercase text-ink-faint">
        Live · <time dateTime={live.date.toISOString()}>{formatSimDate(live.date)}</time>
      </h3>
      <Rows rows={liveRows} />

      <h3 className="mt-3 mb-1.5 font-mono text-micro uppercase text-ink-faint">Physical</h3>
      <Rows rows={fixed} />

      {body.missions.length > 0 && (
        <p className="mt-3 text-[11px] leading-4 text-ink-muted">
          <span className="text-ink-faint">Missions </span>
          {body.missions.join(' · ')}
        </p>
      )}
      <p className="mt-3 border-t border-hairline pt-2 text-[10px] leading-4 text-ink-faint">
        Source: NASA NSSDCA fact sheets · positions: astronomy-engine (VSOP87)
      </p>
    </SpotlightCard>
  )
}
