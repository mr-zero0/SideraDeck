import { aiConfig } from '../../config'
import type { ScaleMode } from '../../schemas/scene'
import { useSpaceStore } from '../../store/useSpaceStore'
import { Segmented } from './primitives/Segmented'
import { ShareActions } from './ShareActions'

const SCALE_OPTIONS = [
  { value: 'navigable', label: 'Navigable' },
  { value: 'true', label: 'True scale' },
] as const satisfies readonly { value: ScaleMode; label: string }[]

export function TopBar() {
  const scaleMode = useSpaceStore((s) => s.scaleMode)
  const setScaleMode = useSpaceStore((s) => s.setScaleMode)
  const ageTierId = useSpaceStore((s) => s.ageTierId)
  const setAgeTier = useSpaceStore((s) => s.setAgeTier)
  const fdeOpen = useSpaceStore((s) => s.fdeOpen)
  const toggleFde = useSpaceStore((s) => s.toggleFde)
  const firstPerson = useSpaceStore((s) => s.pov === 'vantage')

  return (
    <header className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-hairline bg-void/40 px-3 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 sm:gap-x-4 sm:px-6">
      <h1 className="mr-auto font-sans text-sm font-semibold tracking-[0.18em] text-ink uppercase">SideraDeck</h1>

      <label className="flex items-center gap-2 font-mono text-micro uppercase text-ink-faint">
        <span className="sr-only sm:not-sr-only">Audience</span>
        <select
          value={ageTierId}
          onChange={(e) => setAgeTier(e.target.value)}
          className="rounded-panel border border-hairline bg-panel px-2 py-1.5 font-mono text-micro uppercase text-ink"
        >
          {aiConfig.tiers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label} · {t.ages}
            </option>
          ))}
        </select>
      </label>

      <Segmented
        label="Scale mode"
        value={scaleMode}
        options={SCALE_OPTIONS.map((o) => (firstPerson ? { ...o, disabled: o.value !== 'true', title: 'First person is always true scale' } : o))}
        onChange={setScaleMode}
      />

      <ShareActions />

      <button
        type="button"
        aria-pressed={fdeOpen}
        onClick={toggleFde}
        title="Engineering telemetry: FPS, draw calls, LLM provider, latency, injected data"
        // Engineering inspector: a laptop tool; on phones it would push the bar to a third row.
        className="hidden rounded-panel border border-hairline px-3 py-1.5 sm:inline-block font-mono text-micro uppercase text-ink-muted hover:text-ink aria-pressed:bg-hairline aria-pressed:text-ink"
      >
        FDE
      </button>
    </header>
  )
}
