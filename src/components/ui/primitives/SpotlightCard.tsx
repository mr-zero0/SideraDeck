import { useRef, type HTMLAttributes, type PointerEvent } from 'react'

/**
 * Hairline card with a faint pointer-following highlight (same idea as React Bits' Spotlight Card,
 * written in-house: no animation library, no motion when the pointer is still).
 */
export function SpotlightCard({ className = '', children, ...rest }: HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null)
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    el.style.setProperty('--spot-x', `${e.clientX - r.left}px`)
    el.style.setProperty('--spot-y', `${e.clientY - r.top}px`)
  }
  return (
    <section ref={ref} onPointerMove={onMove} className={`spotlight-card rounded-panel border border-hairline bg-panel/85 ${className}`} {...rest}>
      {children}
    </section>
  )
}
