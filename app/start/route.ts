import { getSession } from '@/features/auth/session.server'
import { landingPage } from '@/features/exam-area/landing.server'
import { defaultLocale, isLocale, type Locale } from '@/features/i18n/types'

/** The language the learner last used, else the first of the browser's that the site has. */
function localeOf(headers: Headers): Locale {
  const chosen = /(?:^|;\s*)NEXT_LOCALE=([^;]*)/.exec(headers.get('cookie') ?? '')?.[1]
  const spoken = (headers.get('accept-language') ?? '').split(',').map((each) => each.trim().slice(0, 2).toLowerCase())
  return [chosen, ...spoken].find((each): each is Locale => isLocale(each)) ?? defaultLocale
}

/** `/start`, where the installed app starts (#169): leads to the home of whoever is signed in. */
export async function GET(request: Request): Promise<Response> {
  const session = await getSession()
  const home = await landingPage(session?.user, localeOf(request.headers))
  return new Response(null, { headers: { 'Cache-Control': 'private, no-store', Location: home }, status: 302 })
}
