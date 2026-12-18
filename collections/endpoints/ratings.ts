import type { Endpoint } from 'payload'

import { getActivePayloadUser } from '../../src/lib/payload/access/values'

/**
 * `GET /api/exam-submissions/ratings.csv`: for an admin, the letters a person gave points beside the AI's grade (#157),
 * without the learners, to calibrate the grades with.
 */
export const ratingsEndpoint: Endpoint = {
  handler: async (req) => {
    if (getActivePayloadUser(req.user)?.role !== 'admin') return Response.json({ status: 'forbidden' }, { status: 403 })
    const { ratingsCsv } = await import('../../src/features/exam-area/writing/person/ratings')
    return new Response(await ratingsCsv(req.payload), {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Disposition': 'attachment; filename="letter-ratings.csv"',
        'Content-Type': 'text/csv; charset=utf-8',
      },
    })
  },
  method: 'get',
  path: '/ratings.csv',
}
