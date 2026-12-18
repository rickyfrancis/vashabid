import { createTranslator } from 'next-intl'

import type { Locale } from '@/features/i18n/types'
import bn from '../../../../messages/bn.json'
import en from '../../../../messages/en.json'
import { dayNumber, type Day } from '../days'
import { germanReadinessAreas } from '../readiness/german-areas'
import type { AreaReadiness } from '../readiness/readiness'

/** What the weekly email (#161) says: counts, minutes and readiness. Never an answer, a letter or a transcript. */
export interface WeekFacts {
  areas: readonly AreaReadiness[]
  done: Record<'letters' | 'lidTests' | 'mocks' | 'practice' | 'reviews' | 'spoken', number>
  /** The minutes of the plan's entries ticked off in the week. */
  minutes: number
  /** The day the next mock exam is suggested, if one is in the next two weeks. */
  nextMock: Day | null
}

const doneKinds = ['practice', 'mocks', 'letters', 'spoken', 'lidTests', 'reviews'] as const

/** The ISO week of a day, such as 2026-W51: weeks begin on Monday, and the first has the year's first Thursday. */
export function weekOf(day: Day): string {
  const number = dayNumber(day)
  // 1 January 1970 was a Thursday: day 0 is weekday 3 counted from Monday.
  const thursday = number - ((number + 3) % 7) + 3
  const year = new Date(thursday * 86_400_000).getUTCFullYear()
  const firstThursday = dayNumber(`${year}-01-01`) + ((3 - ((dayNumber(`${year}-01-01`) + 3) % 7) + 7) % 7)
  return `${year}-W${String((thursday - firstThursday) / 7 + 1).padStart(2, '0')}`
}

const entities: Record<string, string> = { '"': '&quot;', '&': '&amp;', "'": '&#39;', '<': '&lt;', '>': '&gt;' }
const escape = (text: string) => text.replace(/["&'<>]/g, (character) => entities[character])

/** The weekly email in the learner's language, with the link to the exam area and the one to stop it. */
export function weeklyEmail(locale: Locale, facts: WeekFacts, links: { exam: string; unsubscribe: string }): { html: string; subject: string; text: string } {
  const messages = { bn, en }[locale]
  const t = createTranslator({ locale, messages, namespace: 'WeeklyEmail' })
  const r = createTranslator({ locale, messages, namespace: 'ExamArea.readiness' })
  const signature = createTranslator({ locale, messages, namespace: 'AccountEmails' })('signature')

  const done = doneKinds.filter((kind) => facts.done[kind] > 0).map((kind) => t(`done.${kind}`, { count: facts.done[kind] }))
  const areaLines = facts.areas.map(({ area, change, lines, now }) => {
    const name = { german: germanReadinessAreas[area], name: r(`areas.${area}`) }
    if (!now) return { ...name, state: t('notEnough') }
    const points = area === 'hoeren' || area === 'lesen' ? r('percent', { points: now.points }) : r('points', { max: lines.max, points: now.points })
    return { ...name, state: [points, r(`levels.${now.level}`), ...(change === null ? [] : [r('change', { change })])].join(', ') }
  })
  const dateOf = (day: Day) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00.000Z`))
  const says = {
    done: done.length > 0 ? done.join(', ') : t('nothingDone'),
    minutes: t('minutes', { minutes: facts.minutes }),
    nextMock: facts.nextMock ? t('nextMock', { date: dateOf(facts.nextMock) }) : null,
  }

  const text = [
    t('intro'),
    says.minutes,
    `${t('doneTitle')}: ${says.done}`,
    [`${t('readinessTitle')}:`, ...areaLines.map(({ german, name, state }) => `- ${name} (${german}): ${state}`)].join('\n'),
    ...(says.nextMock ? [says.nextMock] : []),
    `${t('open')}: ${links.exam}`,
    `${t('why')} ${t('stop')}: ${links.unsubscribe}`,
    signature,
  ].join('\n\n') + '\n'

  const paragraph = 'margin:0 0 16px;font-size:16px;line-height:1.6'
  const html = `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(t('subject'))}</title></head>
<body style="margin:0;padding:24px 16px;background:#f1f5f9;color:#0f172a;font-family:system-ui,-apple-system,'Segoe UI','Noto Sans Bengali',sans-serif">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border-radius:12px">
<p style="${paragraph}">${escape(t('intro'))}</p>
<p style="${paragraph};font-weight:600">${escape(says.minutes)}</p>
<p style="${paragraph}">${escape(t('doneTitle'))}: ${escape(says.done)}</p>
<p style="margin:0 0 8px;font-size:16px;font-weight:600">${escape(t('readinessTitle'))}</p>
<ul style="margin:0 0 16px;padding-left:20px;font-size:16px;line-height:1.6">
${areaLines.map(({ german, name, state }) => `<li>${escape(name)} (<span lang="de">${escape(german)}</span>): ${escape(state)}</li>`).join('\n')}
</ul>
${says.nextMock ? `<p style="${paragraph}">${escape(says.nextMock)}</p>\n` : ''}<p style="${paragraph}"><a href="${escape(links.exam)}" style="display:inline-block;padding:12px 20px;background:#1e40af;color:#ffffff;border-radius:10px;font-weight:600;text-decoration:none">${escape(t('open'))}</a></p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569">${escape(t('why'))} <a href="${escape(links.unsubscribe)}" style="color:#1e40af">${escape(t('stop'))}</a></p>
<p style="margin:0;font-size:14px;color:#475569">${escape(signature)}</p>
</div>
</body>
</html>
`
  return { html, subject: t('subject'), text }
}
