import { useState } from 'react'
import { registry } from '../../config'
import { useCompact } from '../../hooks/useMediaQuery'
import type { Pov, ScaleJumpLevel } from '../../schemas/scene'
import { useSpaceStore } from '../../store/useSpaceStore'
import { Segmented } from './primitives/Segmented'
import { TimeScrubber } from './TimeScrubber'

const LEVELS = [
  { value: 'planetary', label: 'Planetary' },
  { value: 'solar', label: 'Solar system' },
  { value: 'galactic', label: 'Milky Way' },
  { value: 'localGroup', label: 'Local Group' },
] as const satisfies readonly { value: ScaleJumpLevel; label: string }[]

function BodyBar() {
  const selected = useSpaceStore((s) => s.selectedBodyId)
  const select = useSpaceStore((s) => s.select)
  return (
    <nav aria-label="Celestial bodies" className="overflow-x-auto">
      <ul className="flex min-w-max gap-1 px-4 py-1.5 sm:justify-center sm:px-6">
        {registry.bodies.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              aria-pressed={selected === b.id}
              onClick={() => select(b.id)}
              className="rounded-panel px-3 py-2 font-mono text-micro uppercase text-ink-muted hover:text-ink aria-pressed:bg-hairline aria-pressed:text-ink"
            >
              {b.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function DockButton({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className="rounded-panel border border-hairline px-3 py-1.5 font-mono text-micro uppercase text-ink-muted hover:text-ink aria-pressed:bg-hairline aria-pressed:text-ink"
    >
      {children}
    </button>
  )
}

/** Bottom toolbar: body selection, camera POV, time controls and the two drawers. */
export function BottomDock() {
  const pov = useSpaceStore((s) => s.pov)
  const level = useSpaceStore((s) => s.scaleJumpLevel)
  const setPov = useSpaceStore((s) => s.setPov)
  const setLevel = useSpaceStore((s) => s.setScaleJumpLevel)
  const panel = useSpaceStore((s) => s.panel)
  const setPanel = useSpaceStore((s) => s.setPanel)
  const compact = useCompact()
  const [timeOpen, setTimeOpen] = useState(false)
  const povOptions = [
    { value: 'orbital', label: compact ? 'Orbit' : 'Orbital' },
    { value: 'vantage', label: 'First person' },
    { value: 'scaleJump', label: compact ? 'Scale' : 'Scale jump' },
  ] as const satisfies readonly { value: Pov; label: string }[]

  return (
    <div className="pointer-events-auto border-t border-hairline bg-void/70 pb-[env(safe-area-inset-bottom)]">
      <BodyBar />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline px-3 py-2 sm:px-6" role="toolbar" aria-label="View controls">
        <Segmented label="Camera point of view" value={pov} options={povOptions} onChange={setPov} />
        {pov === 'scaleJump' && <Segmented label="Scale level" value={level} options={LEVELS} onChange={setLevel} />}
        {/* Phones: time controls fold into one button to keep the dock to two rows. */}
        {compact ? (
          <DockButton pressed={timeOpen} onClick={() => setTimeOpen(!timeOpen)}>
            Time
          </DockButton>
        ) : (
          <TimeScrubber />
        )}
        <div className="ml-auto flex gap-2">
          <DockButton pressed={panel === 'explore'} onClick={() => setPanel(panel === 'explore' ? null : 'explore')}>
            Explore
          </DockButton>
          <DockButton pressed={panel === 'gallery'} onClick={() => setPanel(panel === 'gallery' ? null : 'gallery')}>
            {compact ? 'Gallery' : 'Mission gallery'}
          </DockButton>
          <DockButton pressed={panel === 'guide'} onClick={() => setPanel(panel === 'guide' ? null : 'guide')}>
            {compact ? 'Guide' : 'AI guide'}
          </DockButton>
        </div>
        {compact && timeOpen && (
          <div className="w-full">
            <TimeScrubber />
          </div>
        )}
      </div>
    </div>
  )
}
