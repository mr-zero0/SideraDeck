import { useState } from 'react'
import { getBody, getCraft, getExoplanet, getStarVantage, lightEchoesConfig, sceneConfig } from '../../config'
import { LY_PER_PC, lightEcho } from '../../lib/lightEcho'
import { magnification } from '../../lib/photometry'
import { makePostcard } from '../../lib/postcard'
import { encodeView } from '../../lib/shareState'
import { useSpaceStore } from '../../store/useSpaceStore'
import { captureView } from '../../store/viewActions'
import { liveStarVantage, snapshot, VANTAGE_STAR_TARGET } from '../canvas/simContext'

const CREDIT = 'SideraDeck · positions: astronomy-engine, JPL Horizons · textures: Solar System Scope (CC BY 4.0) · stars: HYG (CC BY-SA 4.0)'
const STATUS_MS = 2500

function targetName(id: string | null | undefined, vantageStarName: string | null): string | null {
  if (!id) return null
  if (id === VANTAGE_STAR_TARGET) return vantageStarName
  if (id.startsWith('craft:')) return getCraft(id.slice('craft:'.length))?.name ?? null
  return getBody(id).name
}

/** Factual caption: where, looking at what, when, through which optics. */
function caption(): string[] {
  const s = useSpaceStore.getState()
  const v = captureView()
  const when = `${new Date(v.dateMs ?? Date.now()).toISOString().slice(0, 16).replace('T', ' ')} UTC`
  if (s.pov !== 'vantage') {
    const where = s.pov === 'scaleJump' ? `${s.scaleJumpLevel} view` : `Orbiting ${getBody(s.selectedBodyId).name}`
    return [where, when]
  }
  const vt = s.vantage
  const exo = vt.kind === 'exoplanet' ? getExoplanet(vt.id) : undefined
  const where =
    vt.kind === 'body' ? `On ${getBody(vt.id).name}` : vt.kind === 'craft' ? `Aboard ${getCraft(vt.id)?.name ?? vt.id}` : exo ? `On ${exo.name}` : `Near ${getStarVantage(vt.id)?.name ?? vt.id}`
  const target = targetName(s.lookTargetId, exo ? exo.host.name : vt.kind === 'star' ? (getStarVantage(vt.id)?.name ?? null) : null)
  const optics = `field ${s.fovDeg.toPrecision(2)}° (${Math.round(magnification(s.fovDeg, sceneConfig.optics))}×)`
  const lines = [target ? `${where}, looking at ${target}` : where, `${when} · ${optics}`]
  // Light-time postcard: from a star, Earth is seen as it was when its light set out.
  // The PNG leaves the app: say plainly which parts are invented.
  if (exo) lines.push('Illustrative ground and sky · star, Sun and distances from the NASA Exoplanet Archive')
  if ((vt.kind === 'star' || exo) && liveStarVantage.sunDistancePc > 0) {
    const e = lightEcho(liveStarVantage.sunDistancePc * LY_PER_PC, new Date(v.dateMs ?? Date.now()))
    lines.push(`Earth seen here as it was about ${e.label}${e.event ? ` · around then: ${e.event.text}` : e.beforeHistory ? ` · ${lightEchoesConfig.beforeHistory.toLowerCase()}` : ''}`)
  }
  return lines
}

export function shareUrl(): string {
  return `${location.origin}${location.pathname}#${encodeView(captureView())}`
}

/** Share link + PNG postcard. Uses the native share sheet on phones, clipboard / download elsewhere. */
export function ShareActions() {
  const [status, setStatus] = useState<string | null>(null)
  const flash = (msg: string) => {
    setStatus(msg)
    window.setTimeout(() => setStatus(null), STATUS_MS)
  }

  const share = async () => {
    const url = shareUrl()
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'SideraDeck view', url })
      else {
        await navigator.clipboard.writeText(url)
        flash('Link copied')
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) flash('Could not share the link')
    }
  }

  const photo = async () => {
    const shot = snapshot.capture?.()
    if (!shot) return flash('View not ready')
    try {
      const blob = await makePostcard({ ...shot, caption: caption(), credit: CREDIT })
      const name = `sideradeck-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`
      const file = new File([blob], name, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ files: [file], title: 'SideraDeck postcard' })
        return
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = name
      a.click()
      URL.revokeObjectURL(a.href)
      flash('Postcard saved')
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) flash('Could not make the postcard')
    }
  }

  const btn = 'rounded-panel border border-hairline px-3 py-1.5 font-mono text-micro uppercase text-ink-muted hover:text-ink'
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={share} className={btn}>
        Share
      </button>
      <button type="button" onClick={photo} className={btn}>
        Photo
      </button>
      <span role="status" aria-live="polite" className="font-mono text-micro text-signal">
        {status}
      </span>
    </div>
  )
}
