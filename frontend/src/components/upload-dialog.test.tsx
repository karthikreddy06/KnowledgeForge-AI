import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { UploadDialog } from './upload-dialog'
import { ToastProvider } from '../state/toasts'
import { api } from '../api/client'

Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') } },
  close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') } },
})

it('validates dropped files before posting them', async () => {
  const upload = vi.spyOn(api, 'upload')
  render(
    <QueryClientProvider client={new QueryClient()}><ToastProvider>
      <UploadDialog onClose={() => undefined} openDocument={() => undefined} />
    </ToastProvider></QueryClientProvider>,
  )
  const dropZone = screen.getByText('Drop files here').parentElement!
  fireEvent.drop(dropZone, { dataTransfer: { files: [new File(['x'], 'wrong.exe')] } })
  expect(screen.getByText(/Choose a PDF/)).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: /^Upload files$/ }))
  expect(upload).not.toHaveBeenCalled()
})
