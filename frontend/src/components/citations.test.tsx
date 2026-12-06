import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it } from 'vitest'
import { AnswerMarkdown, SourcePanel } from './citations'
import type { Citation } from '../api/types'

const source: Citation = {
  number: 1, filename: 'relay.pdf', document_id: 'document-1', chunk_id: 'chunk-1',
  chunk_position: 2, page: 4, excerpt: 'The emergency code is Example-1.',
}

it('opens the correct verified evidence from an inline reference', async () => {
  function Fixture() {
    const [selected, setSelected] = useState<number | null>(null)
    return (
      <>
        <AnswerMarkdown text="The emergency code is Example-1. [1] Unknown [2]" citations={[source]} onCitation={(citation) => setSelected(citation.number)} />
        {selected && <SourcePanel citations={[source]} selected={selected} onSelect={setSelected} coverage={null} onClose={() => setSelected(null)} />}
      </>
    )
  }
  render(<QueryClientProvider client={new QueryClient()}><Fixture /></QueryClientProvider>)
  await userEvent.click(screen.getByRole('button', { name: /open citation 1/i }))
  expect(screen.queryByRole('button', { name: /open citation 2/i })).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Source evidence' })).toHaveFocus()
  expect(screen.getByText('Page 4 · Chunk 3')).toBeVisible()
  expect(screen.getByText('chunk-1')).toBeVisible()
  expect(screen.getByText(source.excerpt, { selector: 'mark' })).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Close source evidence' }))
  expect(screen.queryByRole('heading', { name: 'Source evidence' })).not.toBeInTheDocument()
})

it('renders code and ignores active links from source content', () => {
  const { container } = render(<AnswerMarkdown text={'```txt\nconsole.log("sample");\n```\n\n[open](https://example.test/)'} />)
  expect(container.querySelector('pre > code')).toHaveTextContent('console.log("sample");')
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})

it('keeps source HTML inert and suppresses remote media', () => {
  const { container } = render(<AnswerMarkdown text={'<script>ignored()</script>\n\n![Remote image](https://example.test/image.png)'} />)
  expect(container.querySelector('script')).toBeNull()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByText('Remote image')).toBeVisible()
})
