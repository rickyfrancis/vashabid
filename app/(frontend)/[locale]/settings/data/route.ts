import { AccountService } from '@/features/account/service'
import { getSession } from '@/features/auth/session.server'
import { defaultLocale, isLocale } from '@/features/i18n/types'

/**
 * The signed-in learner's own data as a file. Not under `/api`, which answers
 * on private addresses only (#104). Whose data it is comes from the session;
 * nothing in the address names an account.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const session = await getSession()

  if (!session) {
    return new Response(null, {
      headers: { 'Cache-Control': 'private, no-store', Location: `/${isLocale(locale) ? locale : defaultLocale}/login` },
      status: 303,
    })
  }

  const day = new Date().toISOString().slice(0, 10)
  const parts = new AccountService().ownData(session.user)
  const encoder = new TextEncoder()
  // Sent while it is read; a read that fails breaks the download off instead of ending the file early.
  const file = new ReadableStream<Uint8Array>({
    cancel: async () => {
      await parts.return(undefined)
    },
    pull: async (controller) => {
      const { done, value } = await parts.next()
      if (done) controller.close()
      else controller.enqueue(encoder.encode(value))
    },
  })

  return new Response(file, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="vashabid-data-${day}.json"`,
      'Content-Type': 'application/json; charset=utf-8',
    },
  })
}
