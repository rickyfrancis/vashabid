/** An answer for one signed-in learner: nothing on the way may keep it. */
export const privateJson = (body: unknown, status = 200): Response =>
  Response.json(body, { headers: { 'Cache-Control': 'private, no-store' }, status })
