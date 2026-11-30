import { sceneConfig } from '../../config'
import { useSpaceStore } from '../../store/useSpaceStore'

/** Round field stop when looking through binoculars or a telescope, so magnified views read as optics. */
export function EyepieceFrame() {
  const active = useSpaceStore((s) => s.pov === 'vantage' && s.fovDeg < sceneConfig.optics.eyepieceBelowFovDeg)
  if (!active) return null
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ background: 'radial-gradient(circle at 50% 50%, transparent 0, transparent 41vmin, rgb(0 0 0 / 0.55) 43vmin, rgb(0 0 0 / 0.96) 46vmin)' }}
    />
  )
}
