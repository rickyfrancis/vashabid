import { commitTransaction, initTransaction, killTransaction, type Endpoint, type PayloadRequest } from 'payload'

import { ConflictActionError, conflictActions, resolveImportConflict, type ConflictAction } from './conflict-actions'

/** The fingerprint of the incoming values the editor was shown, from the JSON body: `{ incomingFingerprint }`. */
async function incomingFingerprintOf(req: PayloadRequest): Promise<string> {
  const body = (await req.json?.().catch(() => null)) as { incomingFingerprint?: unknown } | null
  return typeof body?.incomingFingerprint === 'string' ? body.incomingFingerprint : ''
}

function handlerFor(action: ConflictAction): Endpoint['handler'] {
  return async (req: PayloadRequest) => {
    const id = req.routeParams?.id
    const startedHere = await initTransaction(req)
    try {
      const result = await resolveImportConflict(req.payload, {
        action,
        conflict: String(id ?? ''),
        incomingFingerprint: await incomingFingerprintOf(req),
        req,
        user: req.user,
      })
      if (startedHere) await commitTransaction(req)
      return Response.json(result)
    } catch (error) {
      if (startedHere) await killTransaction(req)
      if (error instanceof ConflictActionError) {
        return Response.json({ error: error.message }, { status: error.status })
      }
      req.payload.logger?.error?.(`The import conflict action ${action} on ${String(id)} failed: ${String(error)}`)
      return Response.json({ error: 'The action failed; nothing was changed.' }, { status: 500 })
    }
  }
}

/**
 * The conflict actions over REST, on the Import Conflicts collection:
 * `POST /api/import-conflicts/:id/take` ("take Wörter's version") and
 * `POST /api/import-conflicts/:id/keep` ("keep mine"), with the body
 * `{ incomingFingerprint }` of the incoming values shown. The action checks
 * who asks (editors and admins only) and runs in one transaction, the
 * conflict locked first: the document and the conflict change together or
 * not at all.
 */
export const conflictActionEndpoints: Endpoint[] = conflictActions.map((action) => ({
  handler: handlerFor(action),
  method: 'post',
  path: `/:id/${action}`,
}))
