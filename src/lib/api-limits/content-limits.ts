import type { Endpoint, PayloadRequest, SanitizedConfig } from 'payload'
import { isNumber } from 'payload/shared'

import { MAX_DEPTH, MAX_PAGE_SIZE } from './limits'

type Params = Record<string, unknown>

/**
 * Puts the limits on what one API request may read around every endpoint of the config.
 *
 * Only requests over HTTP pass an endpoint. A hook or a page that reads through the Local API does not, not even with
 * the `req` of an API request, so it still gets all it asks for.
 */
export function withContentLimits(config: SanitizedConfig): SanitizedConfig {
  for (const owner of [config, ...config.collections, ...config.globals]) {
    if (owner.endpoints) owner.endpoints = owner.endpoints.map(limited)
  }

  return config
}

function limited(endpoint: Endpoint): Endpoint {
  return {
    ...endpoint,
    handler: async (req) => {
      limitDepth(req)
      if (endpoint.method === 'get') limitRead(req)
      const response = await endpoint.handler(req)
      const changesMany = endpoint.path === '/' && (endpoint.method === 'patch' || endpoint.method === 'delete')
      return changesMany ? onePageWhole(response) : response
    },
  }
}

/** Every answer with a document in it can hold related ones, the answer to a change too. */
function limitDepth({ query, searchParams }: PayloadRequest) {
  if (query && 'depth' in query) query.depth = allowedDepth(query.depth)
  // Globals and accounts read it from here.
  if (searchParams?.has('depth')) searchParams.set('depth', String(allowedDepth(searchParams.get('depth'))))
}

function allowedDepth(value: unknown) {
  const depth = isNumber(value) ? Number(value) : MAX_DEPTH
  return Number.isInteger(depth) && depth >= 0 && depth <= MAX_DEPTH ? depth : MAX_DEPTH
}

function limitRead({ data, query, searchParams }: PayloadRequest) {
  if (query) limitPage(query)

  // `data` on a read is what a POST sent in place of a GET has in its JSON; any other body is read later.
  for (const params of [query, data] as (Params | undefined)[]) {
    if (!params) continue

    // A document to answer with in place of the stored one, related ones included. Nothing here asks for that.
    delete params.data
    if ('depth' in params) params.depth = allowedDepth(params.depth)
    limitJoins(params.joins)
  }
  searchParams?.delete('data')
}

function limitJoins(joins: unknown) {
  if (!isObject(joins)) return

  for (const join of Object.values(joins)) if (isObject(join)) limitPage(join)
}

function isObject(value: unknown): value is Params {
  return typeof value === 'object' && value !== null
}

/** In Payload `limit=0` and `pagination=false` mean everything. Here they mean the largest page, like any other excess. */
function limitPage(params: Params) {
  const everything = !('limit' in params) && String(params.pagination) === 'false'
  if (!everything && (!('limit' in params) || isPageSize(params.limit))) return

  params.limit = MAX_PAGE_SIZE
  // With pages on, the answer says how many documents there are and that this is not all of them.
  delete params.pagination
}

function isPageSize(value: unknown) {
  const size = Number(value)
  return Number.isInteger(size) && size >= 1 && size <= MAX_PAGE_SIZE
}

/**
 * A change to many documents acts on all that were selected, also from the admin, but its answer holds no more whole
 * documents than a page. The others are there by id, because the admin counts them.
 */
async function onePageWhole(response: Response) {
  const body: unknown = await response.clone().json().catch(() => null)
  if (!isObject(body) || !Array.isArray(body.docs) || body.docs.length <= MAX_PAGE_SIZE) return response

  const docs = body.docs.map((doc, index) => (index < MAX_PAGE_SIZE ? doc : { id: doc.id }))
  return Response.json({ ...body, docs }, { headers: response.headers, status: response.status })
}
