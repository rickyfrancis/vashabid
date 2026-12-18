import 'server-only'

import { createTranslator } from 'next-intl'

import { hasFeature } from '@/features/account-features/features'
import { getSession } from '@/features/auth/session.server'
import { locales, type Locale } from '@/features/i18n/types'
import { plainNotFound } from '@/lib/private-hosts'
import { MAX_NAME_LENGTH } from '../../results/paper'
import { writingServiceFor } from '../service'
import { sheetHtml, type Words } from './sheet'

/**
 * The sheet for a person (#157): a page of its own to print, for the learner whose letter it is, once it is handed in.
 * `grade=yes` puts the AI's grade on it; `name` the name the learner wrote in, and nothing else names them.
 */
export async function answerSheet(request: Request, { letter, locale }: { letter: string; locale: string }): Promise<Response> {
  const session = await getSession()
  if (!session || !hasFeature(session.user, 'exam') || !/^[1-9]\d{0,8}$/.test(letter) || !locales.includes(locale as Locale)) return plainNotFound()
  const sheet = await writingServiceFor(session.user).sheet(Number(letter))
  if (!sheet) return plainNotFound()

  const asked = new URL(request.url).searchParams
  const name = asked.get('name')?.trim() ?? ''
  const messages = (await import(`../../../../../messages/${locale}.json`)).default
  const words = createTranslator({ locale: locale as Locale, messages, namespace: 'ExamWriting' }) as unknown as Words
  const html = sheetHtml(sheet, { grade: asked.get('grade') === 'yes', lang: locale, name: name && name.length <= MAX_NAME_LENGTH ? name : null, words })
  return new Response(html, { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'text/html; charset=utf-8' } })
}
