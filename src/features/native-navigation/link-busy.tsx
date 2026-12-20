'use client'

import { useLinkStatus } from 'next/link'

/** In a link of the frame: says that the page it leads to is on its way. It takes no room, so nothing moves. */
export function LinkBusy() {
  return useLinkStatus().pending ? <span aria-hidden="true" className="ds-link-busy" data-busy="" /> : null
}
