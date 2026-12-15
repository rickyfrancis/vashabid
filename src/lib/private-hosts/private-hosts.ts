const HOST = /^(\[[\da-f:.]+\]|[a-z\d_-]+(?:\.[a-z\d_-]+)*)(?::\d{1,5})?$/

/** The host name in a `Host` header or a setting, without port and in lower case; null when it is not one. */
function hostName(value: null | string): null | string {
  return value?.trim().toLowerCase().match(HOST)?.[1] ?? null
}

/**
 * The hosts a `PRIVATE_HOSTS` value names; null when it is unset or empty.
 *
 * Any other value has to name hosts and nothing else: a mistake must not be read as "no limit".
 */
export function parsePrivateHosts(setting: string | undefined): null | ReadonlySet<string> {
  if (!setting) return null

  const entries = setting.split(',').filter((entry) => entry.trim() !== '')
  const hosts = new Set<string>()

  for (const entry of entries) {
    const host = hostName(entry)
    if (!host) throw invalid(`${JSON.stringify(entry.trim())} is not a host name`)
    hosts.add(host)
  }

  if (hosts.size === 0) throw invalid('it names no host')
  return hosts
}

function invalid(reason: string) {
  return new Error(
    `PRIVATE_HOSTS is not valid: ${reason}. Write host names separated by commas, such as "admin.example.com,localhost", ` +
      'without https:// and paths. Leave it empty to serve the admin area and the API on every host.',
  )
}

/**
 * Whether a request may use the admin area and the API: `PRIVATE_HOSTS` lists the hosts that may, and without it all
 * may. Read on every call, so one build serves any setting.
 *
 * Only `Host` counts. `x-forwarded-host`, which Next.js prefers in places, is whatever the visitor sent.
 */
export function isPrivateHost(headers: Headers, setting = process.env.PRIVATE_HOSTS): boolean {
  const hosts = parsePrivateHosts(setting)
  if (!hosts) return true

  // A server action posted to a page that doesn't have it: Next.js passes it on to the page that does, in a request of
  // its own to `localhost`. The admin's actions are never needed that way, and the visitor's host is lost.
  if (headers.has('x-action-forwarded')) return false

  const host = hostName(headers.get('host'))
  return host !== null && hosts.has(host)
}

/**
 * Whether a request to the API (`path` is what follows `/api`) asks for an uploaded image, which every host serves. The
 * image optimizer also fetches them this way, from inside the app.
 */
export function isUploadedImage(method: string, path: string[]): boolean {
  const [collection, route, file, ...rest] = path

  return (
    (method === 'GET' || method === 'HEAD') &&
    collection === 'media' &&
    route === 'file' &&
    Boolean(file) &&
    file !== '.' &&
    file !== '..' &&
    !/[/\\]/.test(file) &&
    rest.length === 0
  )
}

/** What the API answers where it is not served. */
export function apiNotFound(): Response {
  return new Response('Not Found', { headers: { 'content-type': 'text/plain; charset=utf-8' }, status: 404 })
}
