import { useState, type ReactNode } from 'react'
import { useCompact } from '../../../hooks/useMediaQuery'

/**
 * Side panel on tablets and laptops; on phones a bottom sheet that starts collapsed to one line,
 * so the 3D view keeps the screen until you ask for details.
 */
export function PanelSheet({ title, children }: { title: string; children: ReactNode }) {
  const compact = useCompact()
  const [open, setOpen] = useState(false)
  if (!compact) return <div className="max-h-full overflow-y-auto">{children}</div>
  return (
    // relative z-10: an open sheet covers the walk pad instead of the pad covering its controls.
    <div className="pointer-events-auto relative z-10 w-full rounded-panel border border-hairline bg-panel/95">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-4 py-3 font-mono text-micro uppercase text-ink"
      >
        {title}
        <span aria-hidden="true" className="text-ink-muted">
          {open ? 'Hide' : 'Show'}
        </span>
      </button>
      {open && <div className="max-h-[45vh] overflow-y-auto border-t border-hairline [&>section]:max-w-none [&>section]:border-0">{children}</div>}
    </div>
  )
}
