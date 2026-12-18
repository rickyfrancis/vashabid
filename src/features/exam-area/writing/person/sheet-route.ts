import 'server-only'

import { createTranslator } from 'next-intl'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { locales, type Locale } from '@/features/i18n/types'
import { plainNotFound } from '@/lib/private-hosts'
import { writingServiceFor } from '../service'
import { sheetHtml } from './sheet'

/**
 * The sheet for a person (#157): a page of its own to print, for the learner whose letter it is, once it is handed in.
 * `grade=yes` puts the AI's grade on it. No name comes here (review 1): the page has a box for one, filled in on the page.
 */
export async function answerSheet(request: Request, { letter, locale }: { letter: string; locale: string }): Promise<Response> {
  const session = await getSession()
  if (!session || !hasFeature(session.user, 'exam') || !/^[1-9]\d{0,8}$/.test(letter) || !locales.includes(locale as Locale)) return plainNotFound()
  const sheet = await writingServiceFor(session.user).sheet(Number(letter))
  if (!sheet) return plainNotFound()

  const asked = new URL(request.url).searchParams
  const messages = (await import(`../../../../../messages/${locale}.json`)).default
  const t = createTranslator({ locale: locale as Locale, messages, namespace: 'ExamWriting.forPerson' })
  const html = sheetHtml(sheet, { grade: asked.get('grade') === 'yes', hint: t('print'), lang: locale })
  return new Response(html, { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/html; charset=utf-8' } })
}
