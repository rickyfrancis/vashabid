/**
 * Who this page was rendered for (#169), for the service worker, which keeps a page only under that account: the marker
 * (`none` when nobody is signed in) and when the session ends. React moves it into the head.
 */
export function AccountStamp({ marker, until }: { marker: string; until: number }) {
  return <meta name="vb-account" content={marker} data-until={until || ''} />
}
