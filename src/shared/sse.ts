// Server-Sent Events, shared by the edge function (parsing provider streams, writing ours)
// and the browser (reading ours). Spec: https://html.spec.whatwg.org/multipage/server-sent-events.html

export type SseMessage = { event: string; data: string }

/** Incremental parser: feed text chunks as they arrive, get complete messages back. */
export function createSseParser(onMessage: (m: SseMessage) => void) {
  let buffer = ''
  let event = 'message'
  let data: string[] = []

  const dispatch = () => {
    if (data.length) onMessage({ event, data: data.join('\n') })
    event = 'message'
    data = []
  }

  return {
    push(chunk: string) {
      buffer += chunk
      const lines = buffer.split(/\r\n|\r|\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line === '') dispatch()
        else if (line.startsWith(':')) continue
        else {
          const i = line.indexOf(':')
          const field = i < 0 ? line : line.slice(0, i)
          const value = i < 0 ? '' : line.slice(i + 1).replace(/^ /, '')
          if (field === 'event') event = value
          else if (field === 'data') data.push(value)
        }
      }
    },
    /** Flush a trailing message that was not followed by a blank line. */
    end() {
      if (buffer) this.push('\n')
      dispatch()
    },
  }
}

export const encodeSse = (event: string, payload: unknown): string => `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`

/** Reads a byte stream as SSE messages. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseMessage> {
  const decoder = new TextDecoder()
  const queue: SseMessage[] = []
  const parser = createSseParser((m) => queue.push(m))
  const reader = body.getReader()
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      parser.push(decoder.decode(value, { stream: true }))
      while (queue.length) yield queue.shift() as SseMessage
    }
    parser.end()
    while (queue.length) yield queue.shift() as SseMessage
  } finally {
    reader.releaseLock()
  }
}
