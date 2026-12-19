/** Which build of the site is running (#169): an open app asks, to know when a newer one is there. Not a secret. */
export function GET(): Response {
  return new Response(process.env.APP_BUILD_ID ?? 'dev', { headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } })
}
