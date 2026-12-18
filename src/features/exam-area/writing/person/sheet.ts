import { levelAreaPoints } from '@/features/exam/scoring'
import { criteria, criterionLevels, germanCriteria, pointsOf } from '../grade'
import { countWords } from '../letter'
import type { LetterSheet } from '../types'
import { raterRoles } from './points'

/** The words of `ExamWriting` in the learner's language. */
export type Words = (key: string, values?: Record<string, number | string>) => string

interface Choices {
  /** The learner ticked it: the AI's grade is on the sheet. */
  grade: boolean
  /** Only what the learner wrote in; null: no name at all. */
  name: null | string
  words: Words
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The levels of a criterion from the highest, with their points. */
const levels = criterionLevels.map((level) => ({ level, points: pointsOf[level] }))

/**
 * A page to print or to keep (#157): the task, the letter and an empty rating sheet with the four official criteria and
 * their levels. The AI's grade only if the learner ticked it; never a name they did not write in. A page of its own, with
 * no script, so that printing it prints nothing of the site.
 */
export function sheetHtml(sheet: LetterSheet, { grade, lang, name, words }: Choices & { lang: string }): string {
  const t = (key: string, values?: Record<string, number | string>) => escape(words(`forPerson.${key}`, values))
  const german = (text: string) => `<span lang="de">${escape(text)}</span>`
  const max = levelAreaPoints.schreiben.max
  const box = '<span class="box" aria-hidden="true"></span>'

  const rows = criteria
    .map(
      (criterion) => `<tr>
        <th scope="row">${german(germanCriteria[criterion])}<br><small>${escape(words(`grade.criteria.${criterion}`))}</small></th>
        ${levels.map(({ level, points }) => `<td>${box}<br>${escape(words(`grade.levels.${level}`))}<br><small>${points}</small></td>`).join('')}
        <td class="note"></td>
      </tr>`,
    )
    .join('')

  const aiGrade =
    grade && sheet.grade
      ? `<section><h2>${t('aiTitle')}</h2><p>${t('aiPoints', { max: sheet.grade.max, points: sheet.grade.points })}</p><ul>${sheet.grade.criteria
          .map(({ criterion, level, points }) => `<li>${german(germanCriteria[criterion])}: ${escape(words(`grade.levels.${level}`))} (${points})</li>`)
          .join('')}</ul></section>`
      : ''

  return `<!DOCTYPE html>
<html lang="${escape(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${t('sheetTitle')}</title>
<style>
  body { font-family: system-ui, sans-serif; line-height: 1.5; margin: 0 auto; max-width: 52rem; padding: 1rem; color: #111; background: #fff; }
  h1 { font-size: 1.5rem; } h2 { font-size: 1.15rem; margin-top: 1.5rem; }
  .letter { white-space: pre-wrap; border: 1px solid #999; padding: 0.75rem; font-size: 1.1rem; }
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 0.9rem; }
  th, td { border: 1px solid #666; padding: 0.35rem; text-align: center; vertical-align: top; }
  th[scope="row"] { text-align: left; }
  td.note { min-width: 8rem; }
  .box { display: inline-block; width: 1rem; height: 1rem; border: 1.5px solid #111; }
  .hint { color: #444; font-size: 0.9rem; }
  @media print {
    body { max-width: none; padding: 0; }
    .hint { display: none; }
    section, table { break-inside: avoid; }
  }
</style>
</head>
<body>
<h1>${t('sheetTitle')}</h1>
<p class="hint">${t('print')}</p>
<p>${t('sheetIntro')}</p>
${name ? `<p>${t('writtenBy', { name })}</p>` : ''}
<section>
<h2>${t('task')}</h2>
<p lang="de">${escape(sheet.task.situation)}</p>
<ol lang="de">${sheet.task.points.map((point) => `<li>${escape(point)}</li>`).join('')}</ol>
</section>
<section>
<h2>${t('letter')}</h2>
<div class="letter" lang="de">${escape(sheet.text)}</div>
<p>${t('words', { count: countWords(sheet.text) })}</p>
</section>
<section>
<h2>${t('rating')}</h2>
<div class="scroll"><table>
<thead><tr><th scope="col">${t('criterion')}</th>${levels.map(() => '<th scope="col"></th>').join('')}<th scope="col">${t('note')}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>
<p>${t('total', { max })}</p>
<p>${t('role')}: ${raterRoles.map((role) => `${box} ${t(`roles.${role}`)}`).join(' &nbsp; ')}</p>
</section>
${aiGrade}
</body>
</html>
`
}

/** The same as plain text, to paste into a message: the task, the letter, and the criteria to give points for. */
export function sheetText(sheet: LetterSheet, { grade, name, words }: Choices): string {
  const t = (key: string, values?: Record<string, number | string>) => words(`forPerson.${key}`, values)
  const scale = levels.map(({ level, points }) => `${points} = ${words(`grade.levels.${level}`)}`).join(', ')
  return [
    t('sheetTitle'),
    t('sheetIntro'),
    ...(name ? [t('writtenBy', { name })] : []),
    '',
    `${t('task')}:`,
    sheet.task.situation,
    ...sheet.task.points.map((point, index) => `${index + 1}. ${point}`),
    '',
    `${t('letter')} (${t('words', { count: countWords(sheet.text) })}):`,
    sheet.text,
    '',
    `${t('rating')} (${scale}):`,
    ...criteria.map((criterion) => `${germanCriteria[criterion]}: __ / 5`),
    t('total', { max: levelAreaPoints.schreiben.max }),
    `${t('role')}: ${raterRoles.map((role) => t(`roles.${role}`)).join(' / ')}`,
    ...(grade && sheet.grade
      ? [
          '',
          `${t('aiTitle')}: ${t('aiPoints', { max: sheet.grade.max, points: sheet.grade.points })}`,
          ...sheet.grade.criteria.map(({ criterion, points }) => `${germanCriteria[criterion]}: ${points} / 5`),
        ]
      : []),
  ].join('\n')
}
