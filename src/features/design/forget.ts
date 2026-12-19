import { modeCookie, textSizeCookie, themeCookie } from './preferences'

/** Called when somebody signs out: their look must not become the next person's on a shared browser. */
export function forgetDesignCookies(jar: { delete: (name: string) => unknown }): void {
  for (const name of [themeCookie, modeCookie, textSizeCookie]) jar.delete(name)
}
