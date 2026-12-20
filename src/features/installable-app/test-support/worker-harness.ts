import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

/** A cache storage that lives in memory, as the browser's does for the worker. */
class FakeCache {
  entries = new Map<string, Response>()
  /** As in a browser, an answer that says `Vary` is found again only by a request that sends the same headers: here, never, unless `ignoreVary`. */
  async match(request: Request | string, options: { ignoreVary?: boolean } = {}) {
    const found = this.entries.get(typeof request === 'string' ? new URL(request, 'http://app.test').href : request.url)
    if (found?.headers.get('vary') && !options.ignoreVary) return undefined
    return found?.clone()
  }
  /** Set by a test: the device has no room left. */
  static isFull = false
  async put(request: Request | string, response: Response) {
    if (FakeCache.isFull) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    const url = typeof request === 'string' ? new URL(request, 'http://app.test').href : request.url
    // As in a browser: put again, it is the newest.
    this.entries.delete(url)
    this.entries.set(url, response)
  }
  async addAll(urls: string[]) {
    for (const url of urls) await this.put(url, new Response(`precached ${url}`, { headers: { 'content-type': 'text/html' } }))
  }
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url))
  }
  async delete(request: Request | string) {
    return this.entries.delete(typeof request === 'string' ? new URL(request, 'http://app.test').href : request.url)
  }
}

export class FakeCaches {
  stores = new Map<string, FakeCache>()
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache())
    return this.stores.get(name)!
  }
  async keys() {
    return [...this.stores.keys()]
  }
  async delete(name: string) {
    return this.stores.delete(name)
  }
  async has(name: string) {
    return this.stores.has(name)
  }
  async match(request: Request | string, options: { ignoreVary?: boolean } = {}) {
    for (const store of this.stores.values()) {
      const found = await store.match(request, options)
      if (found) return found
    }
    return undefined
  }
}

type Listener = (event: Record<string, unknown>) => void

/** `public/sw.js` run against a fake browser: what the network answers is set by the test. */
export function startWorker(network: (request: Request) => Promise<Response> | Response, { build = 'b1', caches = new FakeCaches(), locale }: { build?: string; caches?: FakeCaches; locale?: string } = {}) {
  FakeCache.isFull = false
  /** The worker's clock and timers, moved by the test. */
  const clock = { now: Date.UTC(2027, 0, 10), timers: [] as { at: number; run: () => void }[] }
  const pass = async (ms: number) => {
    clock.now += ms
    for (const timer of clock.timers.splice(0)) (timer.at <= clock.now ? timer.run() : clock.timers.push(timer))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const preload = { enabled: false }
  const listeners: Record<string, Listener> = {}
  const clients = { claimed: false, messages: [] as unknown[] }
  const scope = {
    addEventListener: (type: string, listener: Listener) => void (listeners[type] = listener),
    caches,
    clients: { claim: async () => void (clients.claimed = true), matchAll: async () => [{ postMessage: (data: unknown) => clients.messages.push(data) }] },
    fetch: async (input: Request | string, init?: RequestInit) => network(typeof input === 'string' ? new Request(new URL(input, 'http://app.test'), { method: init?.method }) : input),
    cookieStore: { get: async (name: string) => (name === 'NEXT_LOCALE' && locale ? { value: locale } : null) },
    location: new URL(`http://app.test/sw.js?build=${build}`),
    registration: { navigationPreload: { enable: async () => void (preload.enabled = true) } },
    skipWaiting: async () => {},
  }
  const context = vm.createContext({
    ...scope,
    Headers,
    Promise,
    Request,
    Response,
    URL,
    console,
    Date: { now: () => clock.now },
    DOMException,
    clearTimeout: () => {},
    setTimeout: (run: () => void, ms: number) => void clock.timers.push({ at: clock.now + ms, run }),
    self: scope,
  })
  vm.runInContext(readFileSync(path.resolve('public/sw.js'), 'utf8'), context)

  /** Waits for what the worker has asked to be kept open for. */
  async function lifecycle(type: 'activate' | 'install') {
    const waits: Promise<unknown>[] = []
    listeners[type]?.({ waitUntil: (work: Promise<unknown>) => waits.push(work) })
    await Promise.all(waits)
  }

  /** A navigation or request of the page: the response, or `null` when the worker leaves it to the browser. */
  async function fetchOf(url: string, init: { method?: string; mode?: RequestMode; headers?: Record<string, string>; preload?: Response; early?: boolean } = {}) {
    const request = new Request(new URL(url, 'http://app.test'), { headers: init.headers, method: init.method ?? 'GET' })
    Object.defineProperty(request, 'mode', { value: init.mode ?? 'navigate' })
    const answered: { promise: Promise<Response> | null } = { promise: null }
    const waits: Promise<unknown>[] = []
    listeners.fetch?.({ preloadResponse: Promise.resolve(init.preload), request, respondWith: (promise: Promise<Response>) => (answered.promise = Promise.resolve(promise)), waitUntil: (work: Promise<unknown>) => waits.push(work) })
    const response = answered.promise ? await answered.promise : null
    // `early`: the answer as soon as the page has it, while the worker goes on.
    if (!init.early) await Promise.all(waits)
    return response
  }

  /** What the page tells the worker. */
  async function message(data: unknown, source = { postMessage: (answer: unknown) => void clients.messages.push(answer) }) {
    const waits: Promise<unknown>[] = []
    listeners.message?.({ data, source, waitUntil: (work: Promise<unknown>) => waits.push(work) })
    await Promise.all(waits)
  }

  return { caches, clients, clock, fetchOf, fill: () => void (FakeCache.isFull = true), lifecycle, message, pass, preload }
}
