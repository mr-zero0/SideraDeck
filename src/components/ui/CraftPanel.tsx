import { useEffect } from 'react'
import { KM_PER_AU } from 'astronomy-engine'
import { getCraft, sceneConfig, spacecraftConfig } from '../../config'
import { usePolled } from '../../hooks/usePolled'
import { formatDistance, formatDuration } from '../../lib/format'
import { helioEclAu } from '../../lib/observer'
import { useCraftStore } from '../../store/useCraftStore'
import { craftKey, simDateNow, useSpaceStore } from '../../store/useSpaceStore'
import { SpotlightCard } from './primitives/SpotlightCard'

const LIGHT_KM_PER_S = 299_792.458
const dist = (a: number[], b: number[]) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0))

/** Outside view of a spacecraft: where it is now and a way back aboard. */
export function CraftPanel({ id }: { id: string }) {
  const craft = getCraft(id)
  const setVantage = useSpaceStore((s) => s.setVantage)
  const tracks = useCraftStore((s) => s.tracks)
  const load = useCraftStore((s) => s.load)
  useEffect(() => void load(), [load])

  const live = usePolled(() => {
    const date = simDateNow()
    const p = helioEclAu(craftKey(id), date, tracks)
    const earth = helioEclAu(sceneConfig.vantage.earthId, date, tracks)
    return p && earth ? { fromSunKm: Math.hypot(...p) * KM_PER_AU, fromEarthKm: dist(p, earth) * KM_PER_AU } : null
  }, [id, tracks])

  if (!craft) return null
  const rows: [string, string][] = live
    ? [
        ['From Sun', formatDistance(live.fromSunKm)],
        ['From Earth', formatDistance(live.fromEarthKm)],
        ['Signal time to Earth', formatDuration(live.fromEarthKm / LIGHT_KM_PER_S)],
        ['Launched', craft.launched],
      ]
    : [['Launched', craft.launched]]

  return (
    <SpotlightCard aria-labelledby="craft-title" className="pointer-events-auto w-full max-w-76 p-4">
      <p className="font-mono text-micro uppercase text-ink-faint">Spacecraft</p>
      <h2 id="craft-title" className="mt-0.5 text-lg font-semibold text-ink">
        {craft.name}
      </h2>
      {!live && <p className="mt-1 text-xs text-warn">No JPL Horizons trajectory for this date.</p>}
      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-xs">
        {rows.map(([k, val]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="text-right font-mono text-ink tabular-nums">{val}</dd>
          </div>
        ))}
      </dl>
      <button type="button" disabled={!live} onClick={() => setVantage({ kind: 'craft', id })} className="hud-button mt-3 w-full text-xs disabled:opacity-40">
        Ride along (first person)
      </button>
      <p className="mt-3 border-t border-hairline pt-2 text-[10px] leading-4 text-ink-faint">
        {craft.model
          ? `Model: ${spacecraftConfig.modelSource}. Real size (${craft.model.sizeM} m) and attitude: ${craft.model.pointsAt === 'sun' ? 'shield toward the Sun' : 'antenna toward Earth'}.`
          : 'No NASA 3D model is published for this craft; shown as a marker.'}{' '}
        Trajectory: JPL Horizons.
      </p>
    </SpotlightCard>
  )
}
