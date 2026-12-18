import { levelAreaPoints } from '@/features/exam/scoring'
import { criteria, criterionLevels, germanCriteria, pointsOf, type Criterion, type CriterionLevel } from '../grade'
import { countWords } from '../letter'
import type { LetterSheet } from '../types'
import { raterRoles, type RaterRole } from './points'

/**
 * The words of the sheet. Always German (review 1): the person who rates is a teacher or an examiner of German, whatever
 * language the learner reads the site in. Only the hint around it is in the learner's language.
 */
const de = {
  ai: 'Bewertung durch eine KI: eine Übungsschätzung, kein Prüfungsergebnis',
  aiPoints: (points: number, max: number) => `${points} von ${max} Punkten`,
  criterion: 'Kriterium',
  intro:
    'Eine Person, die Deutsch lernt, hat diesen Brief zur Übung für den „Deutsch-Test für Zuwanderer“ (A2 bis B1) geschrieben. ' +
    'Bitte bewerten Sie ihn nach den vier Kriterien: Kreuzen Sie für jedes Kriterium eine Stufe an, und schreiben Sie gern eine Anmerkung dazu.',
  letter: 'Der Brief',
  levels: { A1: 'A1', A2: 'A2', 'A2-good': 'A2, deutlich', B1: 'B1', 'B1-good': 'B1, deutlich', none: 'nicht erreicht' } satisfies Record<CriterionLevel, string>,
  name: 'Name (wenn gewünscht)',
  note: 'Anmerkung',
  questions: {
    communication: 'Wirkt es als Brief: Anrede, Gruß, Zusammenhang?',
    correctness: 'Grammatik und Rechtschreibung',
    task: 'Sind alle vier Punkte der Aufgabe da?',
    vocabulary: 'Passende und vielfältige Wörter',
  } satisfies Record<Criterion, string>,
  rating: 'Bewertung',
  role: 'Bewertet von',
  roles: { examiner: 'Prüferin oder Prüfer', other: 'Andere Person', teacher: 'Lehrkraft' } satisfies Record<RaterRole, string>,
  task: 'Die Aufgabe',
  title: 'Ein Brief zur Bewertung',
  total: (max: number) => `Gesamt: ____ von ${max} Punkten`,
  words: (count: number) => (count === 1 ? '1 Wort' : `${count} Wörter`),
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The levels of a criterion from the highest, with their points. */
const levels = criterionLevels.map((level) => ({ label: `${de.levels[level]} (${pointsOf[level]})`, level, points: pointsOf[level] }))
const MAX = levelAreaPoints.schreiben.max

/**
 * A page to print or to keep (#157): the task, the letter and an empty rating table with the four official criteria and
 * their levels, and a box for a name that only the page's reader fills in (review 1: no name goes through the server).
 * The AI's grade only if the learner ticked it. A page of its own, with no script, so that printing it prints nothing of
 * the site; `hint`, in the learner's language `lang`, is not printed.
 */
export function sheetHtml(sheet: LetterSheet, { grade, hint, lang }: { grade: boolean; hint: string; lang: string }): string {
  const box = (label: string) => `<span class="box" role="img" aria-label="${escape(label)}"></span>`
  const rows = criteria
    .map((criterion) => {
      const name = germanCriteria[criterion]
      return `<tr>
        <th scope="row">${escape(name)}<br><small>${escape(de.questions[criterion])}</small></th>
        ${levels.map(({ label }) => `<td>${box(`${name}: ${label}`)}</td>`).join('')}
        <td class="note"></td>
      </tr>`
    })
    .join('')

  const aiGrade =
    grade && sheet.grade
      ? `<section><h2>${escape(de.ai)}</h2><p>${escape(de.aiPoints(sheet.grade.points, sheet.grade.max))}</p><ul>${sheet.grade.criteria
          .map(({ criterion, level, points }) => `<li>${escape(germanCriteria[criterion])}: ${escape(de.levels[level])} (${points})</li>`)
          .join('')}</ul></section>`
      : ''

  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(de.title)}</title>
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
  label input { border: 0; border-bottom: 1px solid #111; font: inherit; min-width: 12rem; }
  .hint { color: #444; font-size: 0.9rem; }
  @media print {
    body { max-width: none; padding: 0; }
    .hint { display: none; }
    section, table { break-inside: avoid; }
  }
</style>
</head>
<body>
<h1>${escape(de.title)}</h1>
<p class="hint" lang="${escape(lang)}">${escape(hint)}</p>
<p>${escape(de.intro)}</p>
<p><label>${escape(de.name)}: <input autocomplete="off" type="text"></label></p>
<section>
<h2>${escape(de.task)}</h2>
<p>${escape(sheet.task.situation)}</p>
<ol>${sheet.task.points.map((point) => `<li>${escape(point)}</li>`).join('')}</ol>
</section>
<section>
<h2>${escape(de.letter)}</h2>
<div class="letter">${escape(sheet.text)}</div>
<p>${escape(de.words(countWords(sheet.text)))}</p>
</section>
<section>
<h2>${escape(de.rating)}</h2>
<div class="scroll"><table>
<thead><tr><th scope="col">${escape(de.criterion)}</th>${levels.map(({ label }) => `<th scope="col">${escape(label)}</th>`).join('')}<th scope="col">${escape(de.note)}</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>
<p>${escape(de.total(MAX))}</p>
<p>${escape(de.role)}: ${raterRoles.map((role) => `${box(de.roles[role])} ${escape(de.roles[role])}`).join(' &nbsp; ')}</p>
</section>
${aiGrade}
</body>
</html>
`
}

/** The same as plain text, in German, to paste into a message: the task, the letter, and the criteria to give points for. */
export function sheetText(sheet: LetterSheet, { grade }: { grade: boolean }): string {
  const scale = levels.map(({ level, points }) => `${points} = ${de.levels[level]}`).join(', ')
  return [
    de.title,
    de.intro,
    '',
    `${de.task}:`,
    sheet.task.situation,
    ...sheet.task.points.map((point, index) => `${index + 1}. ${point}`),
    '',
    `${de.letter} (${de.words(countWords(sheet.text))}):`,
    sheet.text,
    '',
    `${de.rating} (${scale}):`,
    ...criteria.map((criterion) => `${germanCriteria[criterion]}: __ / 5`),
    de.total(MAX),
    `${de.role}: ${raterRoles.map((role) => de.roles[role]).join(' / ')}`,
    ...(grade && sheet.grade
      ? ['', `${de.ai}: ${de.aiPoints(sheet.grade.points, sheet.grade.max)}`, ...sheet.grade.criteria.map(({ criterion, points }) => `${germanCriteria[criterion]}: ${points} / 5`)]
      : []),
  ].join('\n')
}
