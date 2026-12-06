import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function open(page: Page, title: string) {
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: title, exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

test('page jump accepts keyboard input immediately and retrieval fields have accessible names', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Control+k')
  const textbox = page.getByRole('dialog', { name: 'Go to page' }).getByRole('textbox', { name: 'Find a page' })
  await expect(textbox).toBeFocused()
  await page.keyboard.type('search playground')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Search Playground', exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Retrieval mode', exact: true })).toHaveValue('hybrid')
  await expect(page.getByRole('spinbutton', { name: 'Top-K', exact: true })).toBeVisible()
})

test('documents, comparison, cited chat, persistence, and analytics against the local services', async ({ page }) => {
  const name = `ember-browser-${randomUUID().slice(0, 8)}.txt`
  const question = 'What is the Ember Observatory maintenance passcode?'
  const file = {
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(`The Ember Observatory maintenance passcode is KF-EMBER-852.\nThe Ember Observatory backups run at 03:15 UTC.\nArchive note: ${randomUUID()}`),
  }
  let doc: string | undefined
  let conversation: string | null = null
  const baseline = await (await page.request.get('/api/stats/activity?days=14')).json()
  try {
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'System status' })).toBeVisible()
    await expect(page.getByText('All systems operational')).toBeVisible()
    await page.getByRole('link', { name: 'Upload documents' }).click()
    const upload = page.getByRole('dialog', { name: 'Upload documents' })
    await upload.getByLabel('Choose documents').setInputFiles(file)
    const firstUpload = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/api/documents/upload'))
    await upload.getByRole('button', { name: 'Upload 1 file', exact: true }).click()
    const response = await firstUpload
    expect(response.ok()).toBeTruthy()
    doc = (await response.json()).document_id
    await expect(upload.getByText('Indexed', { exact: true })).toBeVisible()
    await upload.getByRole('button', { name: 'Done' }).click()

    await page.getByLabel('Find documents').fill(name)
    const row = page.getByRole('row').filter({ hasText: name })
    await expect(row.getByText('Indexed', { exact: true })).toBeVisible()
    await row.getByRole('button', { name: `View details for ${name}`, exact: true }).click()
    const details = page.getByRole('dialog', { name: 'Document details' })
    await expect(details.getByText(/KF-EMBER-852/)).toBeVisible()
    await details.getByRole('button', { name: 'Chunks', exact: true }).click()
    await expect(details.getByText('Chunk 1', { exact: true })).toBeVisible()
    await details.getByRole('button', { name: 'Close dialog' }).click()

    await page.getByRole('button', { name: 'Upload documents' }).click()
    await upload.getByLabel('Choose documents').setInputFiles(file)
    await upload.getByRole('button', { name: 'Upload 1 file', exact: true }).click()
    await expect(upload.getByText('Duplicate', { exact: true })).toBeVisible()
    await upload.getByRole('button', { name: 'Done' }).click()

    await open(page, 'Search Playground')
    await page.getByLabel('Search query', { exact: true }).fill(question)
    await page.getByLabel('Compare methods').check()
    await page.getByLabel('Rerank results').check()
    await page.getByText('All documents', { exact: true }).click()
    await page.getByLabel(name, { exact: true }).check()
    await page.getByText('Documents (1)', { exact: true }).click()
    await page.getByRole('button', { name: 'Run comparison' }).click()
    const rankings = page.locator('.results-panel')
    await expect(rankings).toHaveCount(3)
    for (const mode of ['Semantic', 'BM25 keyword', 'Hybrid']) {
      const column = rankings.filter({ has: page.getByRole('heading', { name: mode, exact: true }) })
      await expect(column.getByText(name, { exact: true })).toBeVisible({ timeout: 40_000 })
      await expect(column.getByText('Reranking', { exact: false }).first()).toBeVisible()
      await expect(column.getByText('Reranker', { exact: false }).first()).toBeVisible()
    }

    await open(page, 'AI Chat')
    await page.getByLabel('Ask a question').fill(question)
    await page.getByRole('button', { name: 'Send message' }).click()
    const answer = page.getByRole('article', { name: 'Assistant answer' })
    await expect(answer.getByText(/KF-EMBER-852/)).toBeVisible({ timeout: 50_000 })
    conversation = new URL(page.url()).searchParams.get('conversation')
    expect(conversation).toBeTruthy()
    await answer.getByRole('button', { name: /Open citation 1/ }).click()
    const evidence = page.getByRole('complementary', { name: 'Source evidence' })
    await expect(evidence.getByText(name, { exact: true })).toBeVisible()
    await expect(evidence.getByText('Verified excerpt')).toBeVisible()
    await expect(evidence.locator('mark')).toHaveText(/KF-EMBER-852/)
    await evidence.getByRole('button', { name: 'Show source context' }).click()
    await expect(evidence.locator('.source-context mark')).toHaveText(/KF-EMBER-852/)
    await page.reload()
    await expect(answer.getByText(/KF-EMBER-852/)).toBeVisible()
    await expect(page.getByRole('complementary', { name: 'Conversation history' }).getByText(question)).toBeVisible()

    await open(page, 'Analytics')
    await expect(page.getByRole('heading', { name: 'Citation coverage' })).toBeVisible()
    await expect(page.getByRole('img', { name: /Daily query activity/ })).toBeVisible()
    const report = await (await page.request.get('/api/stats/activity?days=14')).json()
    expect(report.retrieval_modes.semantic).toBeGreaterThan(baseline.retrieval_modes.semantic)
    expect(report.retrieval_modes.keyword).toBeGreaterThan(baseline.retrieval_modes.keyword)
    expect(report.retrieval_modes.hybrid).toBeGreaterThanOrEqual(baseline.retrieval_modes.hybrid + 2)
    expect(report.citation_coverage.verified).toBeGreaterThan(baseline.citation_coverage.verified)
    await expect(page.getByText(`${report.retrieval_modes.semantic + report.retrieval_modes.keyword + report.retrieval_modes.hybrid}`, { exact: true }).first()).toBeVisible()

    await open(page, 'Knowledge Base')
    await page.getByLabel('Find documents').fill(name)
    await row.getByRole('button', { name: `View details for ${name}`, exact: true }).click()
    await expect(details.getByRole('button', { name: 'Reindex document' })).toBeEnabled()
    const reindex = page.waitForResponse((result) => result.url().includes(`/documents/${doc}/reindex`))
    await details.getByRole('button', { name: 'Reindex document' }).click()
    expect((await reindex).ok()).toBeTruthy()
    await expect(page.getByRole('status').filter({ hasText: 'reindexed.' })).toBeVisible()
    await details.getByRole('button', { name: 'Delete document' }).click()
    const cancelDelete = page.getByRole('dialog', { name: 'Delete document?' }).getByRole('button', { name: 'Cancel' })
    await expect(cancelDelete).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(details).toBeVisible()
    await details.getByRole('button', { name: 'Delete document' }).click()
    await page.getByRole('dialog', { name: 'Delete document?' }).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(row).toHaveCount(0)
    expect((await page.request.get(`/api/documents/${doc}`)).status()).toBe(404)
    doc = undefined

    await open(page, 'AI Chat')
    const history = page.getByRole('complementary', { name: 'Conversation history' })
    await history.getByRole('button', { name: `Delete conversation ${question}` }).click()
    await page.getByRole('dialog', { name: 'Delete conversation?' }).getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(history.getByText(question)).toHaveCount(0)
    conversation = null
  } finally {
    if (doc) await page.request.delete(`/api/documents/${doc}`)
    if (conversation) await page.request.delete(`/api/conversations/${conversation}`)
  }
})

test('settings persist, keyboard navigation works, and the interface fits a phone', async ({ page }) => {
  const initial = await (await page.request.get('/api/settings')).json()
  const changed = initial.top_k === 30 ? 29 : initial.top_k + 1
  try {
    await page.goto('/')
    await page.keyboard.press('Control+k')
    const jump = page.getByRole('dialog', { name: 'Go to page' })
    await expect(jump.getByRole('textbox', { name: 'Find a page' })).toBeFocused()
    await page.keyboard.type('settings')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    const chunkSize = Number(await page.getByLabel('Chunk size (characters)').inputValue())
    await page.getByLabel('Chunk overlap (characters)').fill(String(chunkSize))
    await expect(page.getByText('Chunk overlap must be less than the chunk size.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save backend settings' })).toBeDisabled()
    await page.getByLabel('Chunk overlap (characters)').fill(String(initial.chunk_overlap))
    await page.getByLabel('Default Top-K', { exact: true }).fill(String(changed))
    await page.getByRole('button', { name: 'Save backend settings' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Backend settings saved' })).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Default Top-K', { exact: true })).toHaveValue(String(changed))

    await page.getByRole('radio', { name: 'Dark' }).check()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
    await page.getByRole('checkbox', { name: /Compact sidebar/ }).check()
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible()
    await page.getByRole('radio', { name: 'Light' }).check()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByRole('radio', { name: 'System' }).check()
    await expect(page.getByRole('radio', { name: 'System' })).toBeChecked()

    await page.setViewportSize({ width: 390, height: 844 })
    for (const name of ['Overview', 'Knowledge Base', 'Search Playground', 'Evaluation Lab', 'Analytics', 'AI Chat', 'System Health', 'Settings']) {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.getByRole('dialog').getByRole('link', { name, exact: true }).click()
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy()
    }
  } finally {
    await page.request.patch('/api/settings', { data: { top_k: initial.top_k, chunk_overlap: initial.chunk_overlap } })
  }
})

test('a real unavailable local model degrades health and surfaces an SSE error', async ({ page }) => {
  const name = `stillwater-browser-${randomUUID().slice(0, 8)}.txt`
  const original = await (await page.request.get('/api/settings')).json()
  const seed = await page.request.post('/api/documents/upload', { multipart: { file: {
    name, mimeType: 'text/plain', buffer: Buffer.from(`The Stillwater Dock beacon color is turquoise.\n${name}`),
  } } })
  expect(seed.ok()).toBeTruthy()
  const id = (await seed.json()).document_id
  try {
    await page.goto('/settings')
    await page.getByLabel('Ollama model', { exact: true }).fill('kf-browser-test-missing:latest')
    await page.getByRole('button', { name: 'Save backend settings' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Backend settings saved' })).toBeVisible()
    await open(page, 'System Health')
    await expect(page.getByRole('heading', { name: 'Some services need attention' })).toBeVisible()
    await expect(page.getByText('Unavailable', { exact: true }).first()).toBeVisible()
    await open(page, 'AI Chat')
    await page.getByLabel('Ask a question').fill('What is the Stillwater Dock beacon color?')
    await page.getByRole('button', { name: 'Send message' }).click()
    await expect(page.getByRole('alert').getByText('Ollama is unavailable')).toBeVisible({ timeout: 35_000 })
    await expect(page.getByRole('button', { name: 'Retry question' })).toBeVisible()
    await expect(page.getByRole('article', { name: 'Assistant answer' })).toHaveCount(0)
  } finally {
    await page.request.patch('/api/settings', { data: { ollama_model: original.ollama_model } })
    await page.request.delete(`/api/documents/${id}`)
  }
})
