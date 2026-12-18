import 'server-only'

import { hasLocale } from 'next-intl'
import { getTranslations } from 'next-intl/server'

import { featureSession } from '@/features/account-features/require-feature.server'
import { routing } from '@/features/i18n/routing'
import type { Locale } from '@/features/i18n/types'
import { kindOf } from '@/lib/error-kind'
import { plainNotFound } from '@/lib/private-hosts'
import { privateJson } from '@/lib/private-json'
import type { AttemptReply } from '../item-tasks/types'
import { isFetchOfThePage } from '../listening/routes.server'
import { bodyOf } from '../page-requests'
import { answerSheetHtml, keyHtml, letterHtml, questionsHtml, type PrintLabels } from './printables'
import { mockServiceFor } from './service'

/** More than the answers of a whole section and the word that a recording began. */
const MAX_BODY_BYTES = 32_768
const isNumber = (value: string) => /^[1-9]\d{0,9}$/.test(value)

/**
 * What the page of an open section sends (#151): `answers` by their number, `played` with the task whose recording
 * begins, `choose` with the letter task of Schreiben, and `end` to end the section. A route and not a server action, as for reading: the page can give up a request
 * that hangs. Ending is answered with `result` and nothing more: the page then reads what follows. The log gets only the
 * kind of an error, which would hold the answers.
 */
export async function answerMock(request: Request, mock: string): Promise<Response> {
  try {
    const { refused, session } = await featureSession('exam')
    if (!session) return privateJson({ kind: refused } satisfies AttemptReply<never>, 404)
    // A form on another site can send text, but not this.
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) return privateJson(null, 415)
    const body = await bodyOf(request, MAX_BODY_BYTES)
    if (body === null) return privateJson(null, 413)
    let sent: unknown = null
    try {
      sent = JSON.parse(body)
    } catch {
      // Answered below.
    }
    if (typeof sent !== 'object' || sent === null || !isNumber(mock)) return privateJson(null, 400)
    const { answers, choose, end, played, section } = sent as { answers?: unknown; choose?: unknown; end?: unknown; played?: unknown; section?: unknown }

    const id = Number(mock)
    const now = new Date()
    const service = mockServiceFor(session.user)
    if (played !== undefined) await service.played(id, played, now)
    // Schreiben: task A or B.
    if (choose !== undefined) return privateJson({ kind: await service.chooseLetter(id, choose, now) })
    if (end !== true) return privateJson((await service.save(id, section, answers, now)) satisfies AttemptReply<never>)
    await service.endSection(id, section, answers, now)
    return privateJson({ kind: 'result', result: null } satisfies AttemptReply<null>)
  } catch (error) {
    console.error(`Answers of a mock exam could not be kept (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}

/** A recording of the open Hören, whole, to the page's own `fetch` only, until it has begun to play. */
export async function mockRecording(request: Request, mock: string, task: string): Promise<Response> {
  try {
    if (!isFetchOfThePage(request) || !isNumber(mock) || !isNumber(task)) return plainNotFound()
    const { session } = await featureSession('exam')
    if (!session) return plainNotFound()
    const sound = await mockServiceFor(session.user).recording(Number(mock), Number(task), new Date())
    if (!sound) return plainNotFound()
    return new Response(new Uint8Array(sound), { headers: { 'Cache-Control': 'private, no-store', 'Content-Type': 'audio/mpeg' } })
  } catch (error) {
    console.error(`A recording of a mock exam could not be read (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}

const printFiles = { 'answer-sheet': answerSheetHtml, key: keyHtml, questions: questionsHtml } as const
export type PrintFile = keyof typeof printFiles

/** The labels of the printed files, in the language of the page. */
async function printLabels(locale: Locale): Promise<PrintLabels> {
  const t = await getTranslations({ locale, namespace: 'ExamMock.print' })
  return {
    aiGrade: t('aiGrade'),
    answerSheet: t('answerSheet'),
    key: t('key'),
    letter: t('letter'),
    letterLines: t('letterLines'),
    name: t('name'),
    points: t('points'),
    questions: t('questions'),
    ratingSheet: t('ratingSheet'),
    recordingsOnScreen: t('recordingsOnScreen'),
    task: t('task'),
    taskChoice: t('taskChoice'),
    total: t('total'),
    why: t('why'),
  }
}

const htmlFile = (html: string, name: string, disposition: 'attachment' | 'inline') =>
  new Response(html, {
    headers: { 'Cache-Control': 'private, no-store', 'Content-Disposition': `${disposition}; filename="${name}.html"`, 'Content-Type': 'text/html; charset=utf-8' },
  })

/** A file of a form to print (#151): its answer sheet, its questions, or its answer key, each on its own. */
export async function mockPrintFile(locale: string, form: string, file: string): Promise<Response> {
  try {
    if (!isNumber(form) || !Object.hasOwn(printFiles, file) || !hasLocale(routing.locales, locale)) return plainNotFound()
    const { session } = await featureSession('exam')
    if (!session) return plainNotFound()
    const printable = await mockServiceFor(session.user).printable(Number(form), new Date())
    if (!printable || (file === 'key' && !printable.key) || (file === 'questions' && !printable.questions)) return plainNotFound()
    return htmlFile(printFiles[file as PrintFile](printable, await printLabels(locale), locale), `form-${form}-${file}`, 'inline')
  } catch (error) {
    console.error(`A file of a form could not be made (${kindOf(error)}).`)
    return new Response(null, { headers: { 'Cache-Control': 'private, no-store' }, status: 500 })
  }
}

/**
 * The letter of a mock for a person to rate (#151), as a file: `{ grade, name }`, the grade by AI only if ticked, and a
 * name only if the learner typed one. Neither goes into a log.
 */
export async function mockLetterToRate(request: Request, locale: string, mock: string): Promise<Response> {
  try {
    if (!hasLocale(routing.locales, locale)) return plainNotFound()
    const { refused, session } = await featureSession('exam')
    if (!session) return privateJson({ kind: refused }, 404)
    if (!request.headers.get('content-type')?.startsWith('application/json')) return privateJson(null, 415)
    const body = await bodyOf(request, 4096)
    if (body === null) return privateJson(null, 413)
    let sent: unknown = null
    try {
      sent = JSON.parse(body)
    } catch {
      // Answered below.
    }
    if (typeof sent !== 'object' || sent === null || !isNumber(mock)) return privateJson(null, 400)
    const { grade, name } = sent as { grade?: unknown; name?: unknown }
    const letter = await mockServiceFor(session.user).letterToRate(Number(mock), grade === true, new Date())
    if (!letter) return privateJson(null, 404)
    const given = typeof name === 'string' ? name.slice(0, 100) : null
    return htmlFile(letterHtml(letter, given, await printLabels(locale), locale), 'letter-to-rate', 'attachment')
  } catch (error) {
    console.error(`A letter to rate could not be made (${kindOf(error)}).`)
    return privateJson({ kind: 'failed' }, 500)
  }
}
