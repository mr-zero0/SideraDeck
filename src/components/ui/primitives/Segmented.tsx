type Option<T extends string> = { value: T; label: string; disabled?: boolean; title?: string }

/** Radio-group segmented control; arrow keys move within the group (native radio semantics). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly Option<T>[]
  onChange: (v: T) => void
}) {
  const move = (from: number, step: number) => {
    const enabled = options.filter((o) => !o.disabled)
    const i = enabled.findIndex((o) => o.value === options[from]?.value)
    const next = enabled[(i + step + enabled.length) % enabled.length]
    if (next) onChange(next.value)
  }
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap rounded-panel border border-hairline">
      {options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') move(i, 1)
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') move(i, -1)
            else return
            e.preventDefault()
          }}
          className="flex-auto px-2 py-1.5 font-mono text-micro uppercase text-ink-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 aria-checked:bg-hairline aria-checked:text-ink"
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
