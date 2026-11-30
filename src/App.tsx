import { ErrorBoundary } from './components/ErrorBoundary'
import { SpaceScene } from './components/canvas/SpaceScene'
import { EyepieceFrame } from './components/ui/EyepieceFrame'
import { Hud } from './components/ui/Hud'

const CanvasFallback = (
  <div role="alert" className="grid h-full place-items-center px-6 text-center text-sm text-ink-muted">
    3D view failed to start. This browser may not support WebGL 2.
  </div>
)

export default function App() {
  return (
    <main className="fixed inset-0 bg-void text-ink">
      <div className="absolute inset-0 z-canvas">
        <ErrorBoundary label="canvas" fallback={CanvasFallback}>
          <SpaceScene />
        </ErrorBoundary>
      </div>
      <EyepieceFrame />
      <ErrorBoundary label="hud" fallback={null}>
        <Hud />
      </ErrorBoundary>
    </main>
  )
}
