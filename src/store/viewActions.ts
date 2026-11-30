import type { ViewState } from '../lib/shareState'
import { simDateNow, useSpaceStore } from './useSpaceStore'

/** Snapshot of the current view, for share links and postcards. */
export function captureView(): ViewState {
  const s = useSpaceStore.getState()
  return {
    pov: s.pov,
    bodyId: s.selectedBodyId,
    scaleMode: s.pov === 'vantage' ? s.scaleBeforeVantage : s.scaleMode,
    ...(s.pov === 'scaleJump' ? { level: s.scaleJumpLevel } : {}),
    ...(s.pov === 'vantage' ? { vantage: s.vantage, fovDeg: s.fovDeg, ...(s.lookTargetId ? { targetId: s.lookTargetId } : {}) } : {}),
    dateMs: simDateNow().getTime(),
    rate: s.timeRate,
  }
}

/** Reproduces a view: time first (positions depend on it), then camera mode, then optics and target. */
export function applyView(view: ViewState) {
  const s = useSpaceStore.getState()
  if (view.dateMs !== undefined) s.jumpTo(view.dateMs)
  if (view.rate !== undefined) s.setTimeRate(view.rate)
  if (view.pov !== 'vantage' && s.pov === 'vantage') s.setPov('orbital')
  if (view.scaleMode) useSpaceStore.getState().setScaleMode(view.scaleMode)
  if (view.pov === 'vantage' && view.vantage) {
    useSpaceStore.getState().setVantage(view.vantage)
    if (view.targetId) useSpaceStore.getState().setLookTarget(view.targetId)
    if (view.fovDeg !== undefined) useSpaceStore.getState().setFov(view.fovDeg)
    return
  }
  useSpaceStore.getState().select(view.bodyId)
  if (view.pov === 'scaleJump' && view.level) useSpaceStore.getState().setScaleJumpLevel(view.level)
}
