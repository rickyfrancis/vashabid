import { createHash } from 'node:crypto'

import { sql } from '@payloadcms/db-postgres/drizzle'
import { drizzle } from '@payloadcms/db-postgres/drizzle/node-postgres'
import { jwtVerify } from 'jose'
import type { NextRequest } from 'next/server'
import { JWT_AUTH_VERSION } from 'payload'

/** The cookie Payload keeps the session in. */
const SESSION_COOKIE = 'payload-token'

export const sessionToken = (request: NextRequest) => request.cookies.get(SESSION_COOKIE)?.value

/** How long the database may take for a connection, and for the answer, in milliseconds. Then the request fails. */
const PATIENCE = 5_000

let database: ReturnType<typeof connect> | undefined

/**
 * Connections of its own: `proxy.ts`, which asks on every request, is a bundle apart from the app. Payload in it would be
 * a second one, with limits and caches that the app does not share.
 */
function connect() {
  const opened = drizzle({
    connection: { connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: PATIENCE, max: 3, query_timeout: PATIENCE },
  })
  // Without a listener a connection lost while idle would stop the app. The next question opens a new one.
  opened.$client.on('error', () => {})
  return opened
}

/** The key Payload signs sessions with. */
const key = () => new TextEncoder().encode(createHash('sha256').update(process.env.PAYLOAD_SECRET ?? '').digest('hex').slice(0, 32))

/**
 * Whether this is the session of an active account, as Payload itself would say: signed by this site, not expired, and
 * still in the database. It fails if the database does not say, and then nobody gets the page. So signing out, a new password, a suspension and a deletion count from the next request.
 */
export async function isMember(token: string | undefined): Promise<boolean> {
  const session = token ? await sessionIn(token) : null
  if (!session) return false

  database ??= connect()
  const { rows } = await database.execute(sql`
    SELECT 1 FROM "users" JOIN "users_sessions" ON "users_sessions"."_parent_id" = "users"."id"
    WHERE "users"."id" = ${session.user} AND "users"."account_status" = 'active'
      AND "users_sessions"."id" = ${session.id} AND "users_sessions"."expires_at" > now()
  `)
  return rows.length > 0
}

async function sessionIn(token: string): Promise<{ id: string; user: number } | null> {
  try {
    const { payload, protectedHeader } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    if (protectedHeader.authVersion !== JWT_AUTH_VERSION) return null
    const { collection, id, sid } = payload
    const named = collection === 'users' && typeof sid === 'string' && typeof id === 'number'
    // The column is a Postgres integer.
    return named && Number.isInteger(id) && id > 0 && id < 2 ** 31 ? { id: sid, user: id } : null
  } catch {
    return null
  }
}

/** For tests, which drop their database. */
export async function closeMemberCheck(): Promise<void> {
  await database?.$client.end()
  database = undefined
}
