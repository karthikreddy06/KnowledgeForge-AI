export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const UPLOAD_ACCEPT = '.pdf,.docx,.txt'

export function validateUpload(file: File): string | null {
  if (!/\.(pdf|docx|txt)$/i.test(file.name)) return 'Choose a PDF, DOCX, or TXT file.'
  if (!file.size) return 'This file is empty.'
  if (file.size > MAX_FILE_BYTES) return 'This file exceeds the 10 MB limit.'
  return null
}
