import { lightEchoesConfig } from '../../config'
import { formatYear, lightEcho } from '../../lib/lightEcho'
import { simDateNow } from '../../store/useSpaceStore'

/** "This light left about 2018. Around then on Earth: …" with the event's source one tap away. */
export function LightEchoLine({ lightYears, subject }: { lightYears: number; subject: string }) {
  const e = lightEcho(lightYears, simDateNow())
  return (
    <p className="mt-2 border-t border-hairline pt-2 text-[11px] leading-snug text-ink-muted">
      {subject} left about <span className="font-mono text-ink">{e.label}</span>.{' '}
      {e.event ? (
        <>
          Around then on Earth:{' '}
          <a href={e.event.source} target="_blank" rel="noreferrer" className="pointer-events-auto text-ink underline decoration-hairline-strong underline-offset-2">
            {e.event.text}
          </a>{' '}
          ({e.event.approximate ? 'about ' : ''}
          {formatYear(e.event.year, 1)}).
        </>
      ) : e.beforeHistory ? (
        `${lightEchoesConfig.beforeHistory}.`
      ) : null}
    </p>
  )
}
