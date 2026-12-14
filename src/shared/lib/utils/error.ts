export const getErrorMessage = (error: unknown) => {
  if (error instanceof Error && error.message) {
    return error.message
  }

  const text = String(error ?? '').trim()
  return text || 'Request failed'
}
