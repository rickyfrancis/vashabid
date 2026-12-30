/**
 * Stands in for YouTube in the app that a test starts (#257): loaded into its process with `NODE_OPTIONS`, it answers the
 * server's requests for a video's title itself, so none leaves the computer. A video whose id starts with `gone` is not
 * there.
 */
const real = globalThis.fetch

globalThis.fetch = async (input, init) => {
  const url = new URL(String(input?.url ?? input))
  if (url.hostname !== 'www.youtube.com') return real(input, init)

  const id = new URL(url.searchParams.get('url')).searchParams.get('v')
  return id.startsWith('gone') ? new Response('Not Found', { status: 404 }) : Response.json({ title: `Hörübung ${id}` })
}
