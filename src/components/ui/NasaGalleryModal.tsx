import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { getBody } from '../../config'
import { useSpaceStore } from '../../store/useSpaceStore'

const PAGE_SIZE = '12'
const DETAILS_URL = 'https://images.nasa.gov/details/'

const ImagesSchema = z.object({
  collection: z.object({
    items: z.array(
      z.object({
        data: z.array(z.object({ nasa_id: z.string(), title: z.string(), date_created: z.string().optional() })).min(1),
        links: z.array(z.object({ href: z.string(), rel: z.string().optional() })).optional(),
      }),
    ),
  }),
})
const ApodSchema = z.object({ title: z.string(), url: z.string(), media_type: z.string(), date: z.string(), explanation: z.string() })

type Item = { id: string; title: string; thumb: string; date: string | undefined }
type Load<T> = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; data: T }

async function getJson<T>(url: string, schema: z.ZodType<T>, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) throw new Error((body as { error?: string } | null)?.error ?? `HTTP ${res.status}`)
  return schema.parse(body)
}

function useLoad<T>(url: string, schema: z.ZodType<T>): Load<T> {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' })
  useEffect(() => {
    const c = new AbortController()
    setLoad({ state: 'loading' })
    getJson(url, schema, c.signal)
      .then((data) => setLoad({ state: 'ok', data }))
      .catch((e: unknown) => {
        if (!c.signal.aborted) setLoad({ state: 'error', message: e instanceof Error ? e.message : 'Request failed' })
      })
    return () => c.abort()
  }, [url, schema])
  return load
}

function Apod() {
  const load = useLoad('/api/nasa?source=apod', ApodSchema)
  if (load.state !== 'ok' || load.data.media_type !== 'image') return null
  const a = load.data
  return (
    <figure className="mb-4 grid gap-3 border-b border-hairline pb-4 sm:grid-cols-[160px_1fr]">
      <img src={a.url} alt={a.title} className="aspect-square w-full rounded-panel object-cover" loading="lazy" />
      <figcaption className="text-xs leading-5 text-ink-muted">
        <span className="font-mono text-micro uppercase text-ink-faint">Astronomy Picture of the Day · {a.date}</span>
        <span className="mt-1 block text-sm font-semibold text-ink">{a.title}</span>
        <span className="mt-1 line-clamp-4 block">{a.explanation}</span>
      </figcaption>
    </figure>
  )
}

export default function NasaGalleryModal() {
  const setPanel = useSpaceStore((s) => s.setPanel)
  const body = getBody(useSpaceStore((s) => s.selectedBodyId))
  const [mission, setMission] = useState(body.missions[0] ?? body.name)
  const closeRef = useRef<HTMLButtonElement>(null)
  const query = new URLSearchParams({ source: 'images', q: mission, media_type: 'image', page_size: PAGE_SIZE })
  const load = useLoad(`/api/nasa?${query}`, ImagesSchema)

  useEffect(() => closeRef.current?.focus(), [])
  useEffect(() => setMission(body.missions[0] ?? body.name), [body])

  const items: Item[] =
    load.state === 'ok'
      ? load.data.collection.items.flatMap((it) => {
          const d = it.data[0]
          const thumb = it.links?.find((l) => l.rel === 'preview')?.href ?? it.links?.[0]?.href
          return d && thumb ? [{ id: d.nasa_id, title: d.title, thumb, date: d.date_created?.slice(0, 10) }] : []
        })
      : []

  return (
    <div className="pointer-events-auto fixed inset-0 z-20 grid place-items-center bg-void/70 p-4" onClick={() => setPanel(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gallery-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-4xl flex-col rounded-panel border border-hairline bg-panel"
      >
        <header className="flex flex-wrap items-center gap-3 border-b border-hairline px-4 py-3">
          <h2 id="gallery-title" className="mr-auto text-sm font-semibold text-ink">
            NASA mission gallery · {body.name}
          </h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Mission">
            {[...body.missions, body.name].map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mission === m}
                onClick={() => setMission(m)}
                className="rounded-panel px-2 py-1 font-mono text-micro uppercase text-ink-muted hover:text-ink aria-pressed:bg-hairline aria-pressed:text-ink"
              >
                {m}
              </button>
            ))}
          </div>
          <button ref={closeRef} type="button" onClick={() => setPanel(null)} aria-label="Close gallery" className="hud-button text-xs">
            Esc
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto p-4">
          <Apod />
          {load.state === 'loading' && <p className="text-sm text-ink-faint">Loading images from the NASA Image and Video Library…</p>}
          {load.state === 'error' && (
            <p role="alert" className="text-sm text-warn">
              Could not load images: {load.message}. The gallery needs the /api proxy (npm run dev:api).
            </p>
          )}
          {load.state === 'ok' && items.length === 0 && <p className="text-sm text-ink-muted">No images found for {mission}.</p>}
          <ul className="chroma-grid grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
            {items.map((i) => (
              <li key={i.id}>
                <a href={DETAILS_URL + encodeURIComponent(i.id)} target="_blank" rel="noreferrer" className="group block">
                  <img src={i.thumb} alt={i.title} loading="lazy" className="aspect-square w-full rounded-panel object-cover" />
                  <span className="mt-1 line-clamp-2 block text-[11px] leading-4 text-ink-muted group-hover:text-ink">{i.title}</span>
                  {i.date && <span className="font-mono text-[10px] text-ink-faint">{i.date}</span>}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[10px] text-ink-faint">Images: NASA Image and Video Library. NASA content is generally not subject to copyright in the US.</p>
        </div>
      </div>
    </div>
  )
}
