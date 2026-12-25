/**
 * Who this page was rendered for (#169), for the service worker, which keeps a page only under that account: the marker
 * (`none` when nobody is signed in), when the session ends and the account's start page (#213). React moves it into the
 * head.
 */
export function AccountStamp({ home, marker, until }: { home?: string; marker: string; until: number }) {
  return <meta name="vb-account" content={marker} data-until={until || ''} data-home={home} />
}
