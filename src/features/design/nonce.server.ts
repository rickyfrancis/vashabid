import 'server-only'

import { headers } from 'next/headers'

/** The nonce the proxy put in this request's content security policy, for an inline script. */
export async function cspNonce(): Promise<string | undefined> {
  const policy = (await headers()).get('content-security-policy') ?? ''
  return /'nonce-([^']+)'/.exec(policy)?.[1]
}
