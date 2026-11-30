import { usePolled } from '../../hooks/usePolled'
import { useAskStore } from '../../store/useAskStore'
import { frameStats } from '../canvas/simContext'

const ms = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v)} ms`)

/** Engineering overlay: render stats plus the full trace of the last AI request. Off by default. */
export default function FdeInspector() {
  const stats = usePolled(() => ({ ...frameStats }), [])
  const meta = useAskStore((s) => s.lastMeta)
  const attempts = useAskStore((s) => s.lastAttempts)
  const clientTtft = useAskStore((s) => s.clientTtftMs)

  const rows: [string, string][] = [
    ['FPS', stats.fps.toFixed(0)],
    ['Draw calls', String(stats.drawCalls)],
    ['Triangles', stats.triangles.toLocaleString('en-US')],
    ['LLM provider', meta?.provider ?? '—'],
    ['Cache', meta?.cache ?? '—'],
    ['TTFT (edge)', ms(meta?.ttftMs)],
    ['TTFT (browser)', ms(clientTtft)],
  ]

  return (
    <section
      aria-label="FDE telemetry inspector"
      className="pointer-events-auto max-h-full w-full max-w-72 overflow-y-auto rounded-panel border border-hairline bg-panel/90 p-3 font-mono text-[11px] text-ink-muted"
    >
      <h2 className="mb-2 text-micro uppercase text-ink-faint">FDE inspector</h2>
      <table className="w-full">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="py-0.5 text-left font-normal">
                {k}
              </th>
              <td className="text-right text-ink tabular-nums">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="mt-3 mb-1 text-micro uppercase text-ink-faint">Failover trace</h3>
      {attempts.length === 0 ? (
        <p>No request yet.</p>
      ) : (
        <ol className="space-y-0.5">
          {attempts.map((a, i) => (
            <li key={`${a.provider}-${i}`} className={a.ok ? 'text-ink' : ''}>
              {a.ok ? 'OK  ' : 'SKIP'} {a.provider} · {Math.round(a.ms)} ms{a.error ? ` · ${a.error}` : ''}
            </li>
          ))}
        </ol>
      )}

      <h3 className="mt-3 mb-1 text-micro uppercase text-ink-faint">Verified data injected</h3>
      <pre className="max-h-48 overflow-auto rounded-panel border border-hairline p-2 text-[10px] leading-4 whitespace-pre-wrap text-ink">
        {meta ? JSON.stringify(meta.injected, null, 2) : 'Ask the guide a question to see the grounding payload.'}
      </pre>
    </section>
  )
}
