import { Suspense, lazy, useEffect } from 'react'
import { useSpaceStore } from '../../store/useSpaceStore'
import { ErrorBoundary } from '../ErrorBoundary'
import { BottomDock } from './BottomDock'
import { CraftPanel } from './CraftPanel'
import { TelemetryPanel } from './TelemetryPanel'
import { TopBar } from './TopBar'
import { VantagePanel } from './VantagePanel'
import { PanelSheet } from './primitives/PanelSheet'
import { TouchWalkPad } from './TouchWalkPad'
import { IdentifyCard } from './IdentifyCard'
import { useCompact } from '../../hooks/useMediaQuery'
import { decodeView } from '../../lib/shareState'
import { applyView } from '../../store/viewActions'

const AiGuideDrawer = lazy(() => import('./AiGuideDrawer'))
const NasaGalleryModal = lazy(() => import('./NasaGalleryModal'))
const FdeInspector = lazy(() => import('./FdeInspector'))
const ExplorePanel = lazy(() => import('./ExplorePanel'))

const panelFailed = (name: string) => (
  <p role="alert" className="pointer-events-auto rounded-panel border border-hairline bg-panel p-3 text-xs text-ink-muted">
    {name} failed to load. The 3D view still works.
  </p>
)

const TYPING_TARGETS = 'input, textarea, select, [contenteditable="true"], [role="radiogroup"]'

export function Hud() {
  const cycle = useSpaceStore((s) => s.cycleSelection)
  const panel = useSpaceStore((s) => s.panel)
  const fdeOpen = useSpaceStore((s) => s.fdeOpen)
  const pov = useSpaceStore((s) => s.pov)
  const craftFocusId = useSpaceStore((s) => s.craftFocusId)
  const compact = useCompact()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const s = useSpaceStore.getState()
        if (s.panel) s.setPanel(null)
        else if (s.fdeOpen) s.toggleFde()
        return
      }
      // Target can be window or document, not only an Element.
      if (e.target instanceof Element && e.target.closest(TYPING_TARGETS)) return
      // In first person the arrow keys walk (handled by the camera rig).
      if (useSpaceStore.getState().pov === 'vantage') return
      if (e.key === 'ArrowRight') cycle(1)
      else if (e.key === 'ArrowLeft') cycle(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cycle])

  // Shared links: open the view in the URL hash on load and whenever the hash changes.
  useEffect(() => {
    const open = () => {
      const view = decodeView(location.hash)
      if (view) applyView(view)
    }
    open()
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [])

  return (
    <div className="hud pointer-events-none absolute inset-0 z-hud flex flex-col">
      <TopBar />
      <div className="relative flex min-h-0 flex-1 items-end gap-4 p-3 sm:items-start sm:p-6">
        <TouchWalkPad />
        {pov === 'vantage' && <IdentifyCard />}
        {/* On phones the guide drawer takes the space; the details sheet steps aside. */}
        {!(compact && (panel === 'guide' || panel === 'explore')) && (
          <ErrorBoundary label="telemetry" fallback={panelFailed('Telemetry')}>
            <PanelSheet title={pov === 'vantage' ? 'First person controls' : craftFocusId ? 'Spacecraft' : 'Details'}>
              {pov === 'vantage' ? <VantagePanel /> : craftFocusId ? <CraftPanel id={craftFocusId} /> : <TelemetryPanel />}
            </PanelSheet>
          </ErrorBoundary>
        )}
        {fdeOpen && (
          <ErrorBoundary label="fde" fallback={panelFailed('FDE inspector')}>
            <Suspense fallback={null}>
              <FdeInspector />
            </Suspense>
          </ErrorBoundary>
        )}
        {panel === 'explore' && (
          <ErrorBoundary label="explore" fallback={panelFailed('Explore')}>
            <Suspense fallback={null}>
              <ExplorePanel />
            </Suspense>
          </ErrorBoundary>
        )}
        {panel === 'guide' && (
          <ErrorBoundary label="guide" fallback={panelFailed('AI guide')}>
            <Suspense fallback={null}>
              <AiGuideDrawer />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
      <BottomDock />
      {panel === 'gallery' && (
        <ErrorBoundary label="gallery" fallback={panelFailed('Mission gallery')}>
          <Suspense fallback={null}>
            <NasaGalleryModal />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
