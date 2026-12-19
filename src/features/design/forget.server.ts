import 'server-only'

import { cookies } from 'next/headers'
import { forgetDesignCookies } from './forget'

/** The request's own cookies: removes the look of whoever signs out. */
export async function forgetDesignOfThisBrowser(): Promise<void> {
  forgetDesignCookies(await cookies())
}
