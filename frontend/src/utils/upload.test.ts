import { expect, it } from 'vitest'
import { MAX_FILE_BYTES, validateUpload } from './upload'

it('allows supported extensions case-insensitively', () => {
  for (const extension of ['PDF', 'docx', 'txt']) {
    expect(validateUpload(new File(['fictional content'], `sample.${extension}`))).toBeNull()
  }
})

it('enforces the required type, nonempty body and exact 10 MB cutoff', () => {
  expect(validateUpload(new File(['x'], 'sample.exe'))).toMatch(/PDF/)
  expect(validateUpload(new File([], 'sample.txt'))).toMatch(/empty/)
  expect(validateUpload(new File([new Uint8Array(MAX_FILE_BYTES)], 'limit.txt'))).toBeNull()
  expect(validateUpload(new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'oversize.txt'))).toMatch(/10 MB/)
})
