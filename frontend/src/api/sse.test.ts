import { describe, expect, it } from 'vitest'
import { readEvents } from './sse'

function makeStream(chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
}

describe('SSE framing', () => {
  it('handles byte boundaries, CRLF, multiline data, and heartbeat comments', async () => {
    const source = ': keep-alive\r\n\r\nevent: delta\r\ndata: déjà\r\ndata: vu\r\n\r\nevent: result\ndata: {}\n\n'
    const bytes = Array.from(new TextEncoder().encode(source), (byte) => Uint8Array.of(byte))
    const events = []
    for await (const event of readEvents(makeStream(bytes))) events.push(event)
    expect(events).toEqual([{ name: 'delta', data: 'déjà\nvu' }, { name: 'result', data: '{}' }])
  })

  it('ignores an incomplete final event', async () => {
    const events = []
    for await (const event of readEvents(makeStream([new TextEncoder().encode('event: result\ndata: {}\n')]))) events.push(event)
    expect(events).toEqual([])
  })
})
