import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './client'

afterEach(() => vi.unstubAllGlobals())

const baseRequest = { query: 'What is the code?', mode: 'hybrid' as const }

function streamResponse(body: string) {
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } })
}

describe('API client', () => {
  it('passes a degraded health response through for service-level display', async () => {
    const health = { status: 'degraded', services: { postgres: 'up', qdrant: 'up', ollama: 'down' } }
    const fetch = vi.fn().mockResolvedValue(Response.json(health, { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    await expect(api.health()).resolves.toEqual(health)
    expect(fetch).toHaveBeenCalledWith('/api/health', { signal: undefined })
  })

  it('preserves HTTP validation errors and aborts', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ detail: 'Unavailable', code: 'service_unavailable' }, { status: 503 }))
      .mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))
    vi.stubGlobal('fetch', fetch)
    await expect(api.stats()).rejects.toMatchObject({ status: 503, code: 'service_unavailable' })
    await expect(api.stats(new AbortController().signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('consumes actual status and verified delta events, then returns the final response', async () => {
    const result = { conversation_id: 'conversation', message_id: 'answer', answer: 'The excerpt [1]' }
    const status = vi.fn()
    const delta = vi.fn()
    const fetch = vi.fn().mockResolvedValue(streamResponse(
      'event: status\ndata: {"stage":"retrieving"}\n\nevent: future\ndata: anything\n\n' +
      'event: delta\ndata: {"text":"The excerpt [1]"}\n\nevent: result\ndata: ' + JSON.stringify(result) + '\n\n',
    ))
    vi.stubGlobal('fetch', fetch)
    await expect(api.streamChat(baseRequest, { status, delta })).resolves.toEqual(result)
    expect(status).toHaveBeenCalledExactlyOnceWith('retrieving')
    expect(delta).toHaveBeenCalledExactlyOnceWith('The excerpt [1]')
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify(baseRequest) })
  })

  it('surfaces in-stream service failures and incomplete chat streams', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(streamResponse('event: error\ndata: {"status":503,"code":"service_unavailable","detail":"Ollama is unavailable"}\n\n'))
      .mockResolvedValueOnce(streamResponse('event: status\ndata: {"stage":"generating"}\n\n'))
    vi.stubGlobal('fetch', fetch)
    await expect(api.streamChat(baseRequest, {})).rejects.toMatchObject({ status: 503, message: 'Ollama is unavailable' })
    await expect(api.streamChat(baseRequest, {})).rejects.toMatchObject({ status: 502 })
  })

  it('reads every available document page using the same abort signal', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(Array.from({ length: 200 }, (_, id) => ({ id }))))
      .mockResolvedValueOnce(Response.json([{ id: 200 }]))
    vi.stubGlobal('fetch', fetch)
    const { signal } = new AbortController()
    await expect(api.documents(signal)).resolves.toHaveLength(201)
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/documents?offset=200&limit=200', { signal })
  })
})
