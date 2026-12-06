import { expect, test } from '@playwright/test'

test('runs the isolated evaluation, inspects evidence, and downloads real results', async ({ page }) => {
  await page.goto('/evaluation')
  await expect(page.getByRole('heading', { name: 'Evaluation Lab' })).toBeVisible()
  await expect(page.getByText('Meridian Observatory Network')).toBeVisible()
  for (const method of ['Semantic vector', 'Hybrid RRF', 'Hybrid + reranker']) {
    await page.getByRole('checkbox', { name: method, exact: true }).uncheck()
  }
  await page.getByLabel('Top-K').fill('3')
  await page.getByLabel('Generation questions per method').fill('0')
  const queued = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/evaluation/runs'))
  await page.getByRole('button', { name: 'Run benchmark' }).click()
  const start = await queued
  expect(start.status()).toBe(202)
  const job = await start.json()
  await expect(page.getByText('48 of 48 cases')).toBeVisible({ timeout: 45_000 })
  const report = await (await page.request.get(`/api/evaluation/runs/${job.id}/report`)).json()
  expect(report.summary[0].configuration).toBe('keyword')
  await expect(page.getByRole('heading', { name: 'Configuration comparison' })).toBeVisible()
  await page.locator('.evaluation-case').first().locator('summary').click()
  await expect(page.getByRole('heading', { name: 'Expected evidence' })).toBeVisible()
  await page.getByLabel('Cases').selectOption('unanswerable')
  await expect(page.getByText('Unanswerable', { exact: true })).toHaveCount(6)
  for (const format of ['CSV', 'JSON']) {
    const requested = page.waitForEvent('download')
    await page.getByRole('link', { name: format, exact: true }).click()
    expect((await requested).suggestedFilename()).toContain(job.id)
  }
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Configuration comparison' })).toBeVisible()
})
