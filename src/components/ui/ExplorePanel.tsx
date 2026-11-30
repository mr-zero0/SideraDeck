import { useMemo, useState } from 'react'
import { momentsConfig } from '../../config'
import { useCompact } from '../../hooks/useMediaQuery'
import { decodeView, type ViewState } from '../../lib/shareState'
import { computeSkyEvents } from '../../lib/skyEvents'
import { simDateNow, useSpaceStore } from '../../store/useSpaceStore'
import { applyView } from '../../store/viewActions'
import { Segmented } from './primitives/Segmented'

type Tab = 'moments' | 'events'

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function Card({ title, meta, blurb, onGo }: { title: string; meta?: string; blurb: string; onGo: () => void }) {
  return (
    <li>
      <button type="button" onClick={onGo} className="block w-full rounded-panel border border-hairline p-3 text-left hover:border-hairline-strong focus-visible:border-hairline-strong">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        {meta && <span className="mt-0.5 block font-mono text-micro text-signal tabular-nums">{meta}</span>}
        <span className="mt-1 block text-xs leading-5 text-ink-muted">{blurb}</span>
      </button>
    </li>
  )
}

/** Curated views and computed sky events. Every entry is a share link underneath. */
export default function ExplorePanel() {
  const setPanel = useSpaceStore((s) => s.setPanel)
  const compact = useCompact()
  const [tab, setTab] = useState<Tab>('moments')
  // Computed from the sim date when the tab opens: astronomy-engine searches take a few milliseconds.
  const events = useMemo(() => (tab === 'events' ? computeSkyEvents(simDateNow()) : []), [tab])

  const go = (view: ViewState | null) => {
    if (!view) return
    applyView(view)
    // On phones the panel would cover the view you just jumped to.
    if (compact) setPanel(null)
  }

  return (
    <aside aria-label="Explore" className="pointer-events-auto ml-auto flex max-h-full w-full max-w-md flex-col rounded-panel border border-hairline bg-panel/95">
      <header className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <Segmented
          label="Explore section"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'moments', label: 'Moments' },
            { value: 'events', label: 'Sky events' },
          ]}
        />
        <button type="button" onClick={() => setPanel(null)} aria-label="Close explore" className="hud-button text-xs">
          Esc
        </button>
      </header>
      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {tab === 'moments' && momentsConfig.moments.map((m) => <Card key={m.id} title={m.title} blurb={m.blurb} onGo={() => go(decodeView(m.view))} />)}
        {tab === 'events' &&
          events.map((e) => <Card key={e.id} title={e.title} meta={dateFmt.format(new Date(e.dateMs))} blurb={e.detail} onGo={() => go(e.view)} />)}
        {tab === 'events' && events.length === 0 && <li className="p-3 text-xs text-ink-muted">No events left before the end of the supported date range.</li>}
      </ul>
    </aside>
  )
}
