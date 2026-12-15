import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

function stubClipboard(clipboard: Partial<Clipboard> | undefined) {
  Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
}

describe('copyText', () => {
  afterEach(() => {
    stubClipboard(undefined)
  })

  it('resolves true and writes the text when the write succeeds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard({ writeText })

    await expect(copyText('print(1)')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('print(1)')
  })

  it('resolves false when the write is rejected', async () => {
    stubClipboard({ writeText: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) })

    await expect(copyText('print(1)')).resolves.toBe(false)
  })

  it('resolves false when the Clipboard API is unavailable', async () => {
    stubClipboard(undefined)

    await expect(copyText('print(1)')).resolves.toBe(false)
  })
})
