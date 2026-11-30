import { useEffect, useState } from 'react'
import { sceneConfig } from '../config'

/** Re-reads a fast-changing value (sim clock, live telemetry) at the HUD refresh rate, not 60 fps. */
export function usePolled<T>(read: () => T, deps: readonly unknown[]): T {
  const [value, setValue] = useState(read)
  useEffect(() => {
    setValue(read())
    const id = window.setInterval(() => setValue(read()), sceneConfig.hud.liveRefreshMs)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- caller controls invalidation via deps
  }, deps)
  return value
}
