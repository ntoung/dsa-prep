// Copies text to the clipboard, resolving true only once the write actually
// succeeded - so callers show their "copied" feedback only on success.
// Resolves false (never rejects) when the Clipboard API is unavailable
// (insecure context, old browser) or the write is refused (permission
// denied, document not focused).
export async function copyText(text: string): Promise<boolean> {
  const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard
  if (!clipboard?.writeText) return false
  try {
    await clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
