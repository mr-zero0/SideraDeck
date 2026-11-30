import type { SnapshotLabel } from '../components/canvas/simContext'

export type PostcardInput = {
  png: string
  width: number
  height: number
  cssWidth: number
  cssHeight: number
  labels: SnapshotLabel[]
  caption: string[]
  credit: string
}

const FONT = '"JetBrains Mono", "Cascadia Mono", ui-monospace, monospace'
const LABEL_PX = 11
const CAPTION_PX = 14
const CREDIT_PX = 10
const PAD_PX = 16

/** Greedy word wrap; a single word wider than the line stays whole rather than being cut. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next) > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read the rendered frame'))
    img.src = src
  })
}

/** Composites the rendered frame, the sky labels and a factual caption band into one PNG. */
export async function makePostcard(p: PostcardInput): Promise<Blob> {
  const img = await loadImage(p.png)
  const scale = p.width / p.cssWidth
  const canvas = document.createElement('canvas')
  canvas.width = p.width
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  // Phones are narrow: wrap the caption and credit to the frame width before sizing the band.
  const maxW = p.width - PAD_PX * 2 * scale
  const wrap = (lines: string[], px: number) => {
    ctx.font = `${px * scale}px ${FONT}`
    return lines.flatMap((l) => wrapText(l, maxW, (s) => ctx.measureText(s).width))
  }
  const caption = wrap(p.caption, CAPTION_PX)
  const credit = wrap([p.credit], CREDIT_PX)
  const bandH = Math.round((PAD_PX * 2 + CAPTION_PX * caption.length * 1.5 + CREDIT_PX * credit.length * 1.6) * scale)
  // Resizing resets the context state; fonts are set again below.
  canvas.height = p.height + bandH

  ctx.fillStyle = '#06080d'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0)

  ctx.textBaseline = 'middle'
  for (const l of p.labels) {
    ctx.font = `${LABEL_PX * scale}px ${FONT}`
    ctx.fillStyle = l.star ? 'rgba(139,147,163,0.8)' : 'rgba(230,233,239,0.9)'
    ctx.fillText(l.star ? l.text : l.text.toUpperCase(), (l.x + 8) * scale, l.y * scale)
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.1)'
  ctx.beginPath()
  ctx.moveTo(0, p.height + 0.5)
  ctx.lineTo(canvas.width, p.height + 0.5)
  ctx.stroke()
  let y = p.height + PAD_PX * scale + (CAPTION_PX * scale) / 2
  ctx.font = `${CAPTION_PX * scale}px ${FONT}`
  ctx.fillStyle = '#e6e9ef'
  for (const line of caption) {
    ctx.fillText(line, PAD_PX * scale, y)
    y += CAPTION_PX * 1.5 * scale
  }
  ctx.font = `${CREDIT_PX * scale}px ${FONT}`
  ctx.fillStyle = '#5a6270'
  for (const line of credit) {
    ctx.fillText(line, PAD_PX * scale, y)
    y += CREDIT_PX * 1.6 * scale
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'))
}
