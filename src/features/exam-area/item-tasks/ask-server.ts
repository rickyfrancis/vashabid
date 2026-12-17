/** How long a request may take. One that hangs would hold up everything after it. */
const TIME_LIMIT_MS = 10_000

/**
 * Asks a route of this site for JSON, and gives up after the time limit or when `signal` says so. A site for members only
 * leads a visitor without a session to the sign-in page: that is told like the route itself tells it.
 */
export async function askServer<Reply>(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<{ kind: 'signed-out' } | Reply> {
  const limit = new AbortController()
  const giveUp = () => limit.abort()
  const timer = setTimeout(giveUp, TIME_LIMIT_MS)
  signal?.addEventListener('abort', giveUp)
  try {
    const response = await fetch(url, { ...init, redirect: 'manual', signal: limit.signal })
    if (response.type === 'opaqueredirect') return { kind: 'signed-out' }
    // With 404 comes the reason why somebody is refused.
    if (!response.ok && response.status !== 404) throw new Error(`Answered with ${response.status}`)
    return (await response.json()) as Reply
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', giveUp)
  }
}
