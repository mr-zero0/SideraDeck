import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useCoarsePointer } from '../../hooks/useMediaQuery'
import { useSpaceStore } from '../../store/useSpaceStore'
import { walkInput } from '../canvas/simContext'

const PAD_PX = 112
const KNOB_PX = 44

/** Touch joystick for walking in first person on a world (keyboards use WASD instead). */
export function TouchWalkPad() {
  const coarse = useCoarsePointer()
  const walking = useSpaceStore((s) => s.pov === 'vantage' && (s.vantage.kind === 'body' || s.vantage.kind === 'exoplanet'))
  const pad = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })

  useEffect(() => () => void Object.assign(walkInput, { x: 0, z: 0 }), [])
  if (!coarse || !walking) return null

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = pad.current?.getBoundingClientRect()
    if (!r || e.buttons === 0) return
    const max = (PAD_PX - KNOB_PX) / 2
    let x = e.clientX - (r.left + r.width / 2)
    let y = e.clientY - (r.top + r.height / 2)
    const len = Math.hypot(x, y)
    if (len > max) {
      x = (x / len) * max
      y = (y / len) * max
    }
    setKnob({ x, y })
    walkInput.x = x / max
    walkInput.z = -y / max
  }
  const release = () => {
    setKnob({ x: 0, y: 0 })
    walkInput.x = 0
    walkInput.z = 0
  }

  return (
    <div
      ref={pad}
      role="application"
      aria-label="Walk: drag the knob"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e)
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      className="pointer-events-auto absolute right-3 bottom-20 rounded-full sm:bottom-3 border border-hairline-strong bg-panel/60 touch-none"
      style={{ width: PAD_PX, height: PAD_PX }}
    >
      <span
        className="absolute rounded-full border border-hairline-strong bg-hairline"
        style={{ width: KNOB_PX, height: KNOB_PX, left: (PAD_PX - KNOB_PX) / 2 + knob.x, top: (PAD_PX - KNOB_PX) / 2 + knob.y }}
      />
    </div>
  )
}
