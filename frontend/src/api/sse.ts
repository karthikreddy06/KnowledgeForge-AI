interface StreamEvent {
  name: string
  data: string
}

export async function* readEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<StreamEvent> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let tail = ''
  let name = 'message'
  let data: string[] = []
  let ended = false

  function consume(line: string): StreamEvent | undefined {
    if (!line) {
      const event = data.length ? { name, data: data.join('\n') } : undefined
      name = 'message'
      data = []
      return event
    }
    const separator = line.indexOf(':')
    const field = separator < 0 ? line : line.slice(0, separator)
    const value = separator < 0 ? '' : line.slice(separator + 1).replace(/^ /, '')
    if (field === 'event') name = value || 'message'
    if (field === 'data') data.push(value)
  }

  try {
    while (!ended) {
      const next = await reader.read()
      ended = next.done
      tail += decoder.decode(next.value, { stream: !ended })
      const lines = /\r\n|\n|\r(?!$)/g
      let offset = 0
      for (const match of tail.matchAll(lines)) {
        const event = consume(tail.slice(offset, match.index))
        if (event) yield event
        offset = match.index + match[0].length
      }
      tail = tail.slice(offset)
      if (ended && tail.endsWith('\r')) {
        const event = consume(tail.slice(0, -1))
        if (event) yield event
      }
    }
  } finally {
    if (!ended) await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
