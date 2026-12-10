import type { CollectionBeforeDeleteHook } from 'payload'

/**
 * Removes a reading sentence's read marks (#38) before the sentence is
 * deleted. The generated foreign key is `ON DELETE SET NULL` on a `NOT NULL`
 * column, so Postgres would refuse the delete rather than clear the marks;
 * `afterDelete` is too late. Passed `req`, the marks share the delete's
 * transaction: if it is rolled back, they come back with it.
 */
export const removeSentenceReadMarks: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({
    collection: 'read-marks',
    overrideAccess: true,
    req,
    where: { sentence: { equals: id } },
  })
}
