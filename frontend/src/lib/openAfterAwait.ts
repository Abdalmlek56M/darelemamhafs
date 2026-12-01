export type OpenResult = { url: string; opened: boolean }

/**
 * Opens a link that is only known after a request (iOS Safari blocks window.open after an await).
 * The new tab is opened synchronously inside the tap, then pointed at the real address.
 * If the browser still refuses, `opened` is false and the caller shows the address as a plain link.
 */
export async function openAfterAwait(resolveUrl: () => Promise<string>): Promise<OpenResult> {
  const popup = window.open('about:blank', '_blank')
  if (popup) popup.opener = null
  try {
    const url = await resolveUrl()
    if (!popup) return { url, opened: false }
    popup.location.href = url
    return { url, opened: true }
  } catch (error) {
    popup?.close()
    throw error
  }
}
