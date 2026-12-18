import { examParts, type ExamPart } from '@/features/exam/parts'
import { schreibenCriteria } from '@/features/exam/scoring'
import type { ExamExplanation } from '@/features/exam/types'
import { germanCriteria } from '../writing/grade'

/** The texts of the interface in the files, in the language of the page; the tasks stay German. */
export interface PrintLabels {
  aiGrade: string
  answerSheet: string
  key: string
  letter: string
  letterLines: string
  name: string
  points: string
  questions: string
  ratingSheet: string
  recordingsOnScreen: string
  task: string
  taskChoice: string
  total: string
  why: string
}

export interface PrintTask {
  items: { number: number; options: string[]; prompt: null | string }[]
  /** Schreiben: A or B. */
  letter: 'A' | 'B' | null
  part: ExamPart
  points?: string[]
  situation: null | string
  statements: string[]
  texts: { body: string; heading: null | string }[]
}

/** A form as its printed files need it. The key goes only into its own file, and is null while a mock is open. */
export interface PrintForm {
  form: { number: number; title: string }
  /** Whether the form has a letter to write: the answer sheet has lines for it. */
  hasLetter: boolean
  items: { choices: string[]; number: number; part: ExamPart }[]
  /** Null while a mock is open. */
  key: { explanation: ExamExplanation; number: number; right: string }[] | null
  /** False while a mock of this form is open: then `tasks` is empty. */
  questions: boolean
  tasks: PrintTask[]
}

export interface PrintLetter {
  aiGrade: null | { criteria: Record<keyof typeof schreibenCriteria, number>; points: number }
  task: PrintTask
  text: string
}

const ENTITIES: Record<string, string> = { '"': '&quot;', '&': '&amp;', "'": '&#39;', '<': '&lt;', '>': '&gt;' }
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ENTITIES[char])
const de = (text: string, tag = 'span') => `<${tag} lang="de">${escape(text)}</${tag}>`
const paragraphs = (text: string) => text.split(/\n{2,}/).map((each) => `<p lang="de">${escape(each).replace(/\n/g, '<br>')}</p>`).join('')
const letterOf = (index: number) => String.fromCharCode(97 + index)

/** A page of its own, light on ink, that prints as it is. */
function page(lang: string, title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
body { font: 16px/1.5 system-ui, sans-serif; color: #111; margin: 1.5rem auto; max-width: 48rem; padding: 0 1rem; }
h1 { font-size: 1.5rem; } h2 { font-size: 1.2rem; margin-top: 2rem; border-bottom: 1px solid #999; } h3 { font-size: 1rem; }
table { border-collapse: collapse; width: 100%; } td, th { border-bottom: 1px solid #ccc; padding: .3rem .4rem; text-align: left; vertical-align: top; }
.box { display: inline-block; width: 1rem; height: 1rem; border: 1.5px solid #111; margin: 0 .2rem 0 .6rem; vertical-align: middle; }
.line { border-bottom: 1px solid #777; height: 2rem; }
.text { border: 1px solid #ccc; padding: .5rem 1rem; margin: .5rem 0; }
.blank { display: inline-block; min-width: 3rem; border-bottom: 1px solid #111; }
section, tr { break-inside: avoid; }
@media print { body { margin: 0; } }
</style>
</head>
<body>
${body}
</body>
</html>
`
}

const heading = (form: PrintForm['form'], what: string) => `<h1>${escape(what)}</h1><p>${de(form.title)}</p>`

/** The answer sheet: a box for each mark an item can take, lines for the letter, and an empty place for a name. */
export function answerSheetHtml(form: PrintForm, labels: PrintLabels, lang: string): string {
  const section = (name: string, items: PrintForm['items']) =>
    items.length === 0
      ? ''
      : `<h2 lang="de">${name}</h2><table><tbody>${items
          .map(({ choices, number }) => `<tr><td>${number}</td><td>${choices.map((choice) => `<span class="box"></span>${de(choice)}`).join('')}</td></tr>`)
          .join('')}</tbody></table>`
  const { hasLetter } = form
  const lines = Array.from({ length: 22 }, () => '<div class="line"></div>').join('')
  return page(
    lang,
    `${labels.answerSheet}: ${form.form.title}`,
    `${heading(form.form, labels.answerSheet)}<p>${escape(labels.name)}: <span class="blank" style="min-width: 16rem"></span></p>
${section('Hören', form.items.filter(({ part }) => part.startsWith('hoeren')))}
${section('Lesen', form.items.filter(({ part }) => part.startsWith('lesen')))}
${hasLetter ? `<h2 lang="de">Schreiben</h2><p>${escape(labels.taskChoice)}: <span class="box"></span>A <span class="box"></span>B</p><p>${escape(labels.letterLines)}</p>${lines}` : ''}`,
  )
}

function taskHtml(task: PrintTask, labels: PrintLabels): string {
  const title = task.letter ? `${examParts[task.part].label}, ${labels.task} ${task.letter}` : examParts[task.part].label
  const texts = task.texts.map(({ body, heading: textHeading }) => `<div class="text">${textHeading ? de(textHeading, 'h3') : ''}${paragraphs(body)}</div>`).join('')
  const statements = task.statements.length ? `<ol type="a" lang="de">${task.statements.map((each) => `<li>${escape(each)}</li>`).join('')}</ol>` : ''
  const items = task.items
    .map(({ number, options, prompt }) => `<li value="${number}" lang="de">${prompt ? escape(prompt) : '…'}${options.length ? `<br>${options.map((option, index) => `${letterOf(index)}) ${escape(option)}`).join('&nbsp;&nbsp; ')}` : ''}</li>`)
    .join('')
  const points = task.points?.length ? `<ul lang="de">${task.points.map((each) => `<li>${escape(each)}</li>`).join('')}</ul>` : ''
  return `<section><h3 lang="de">${escape(title)}</h3>${task.situation ? `<p>${de(task.situation, 'strong')}</p>` : ''}${statements}${texts}${items ? `<ol>${items}</ol>` : ''}${points}</section>`
}

/** The questions of the form: every task as the exam prints it, and nothing of the answers. */
export function questionsHtml(form: PrintForm, labels: PrintLabels, lang: string): string {
  const of = (prefix: string) => form.tasks.filter(({ part }) => part.startsWith(prefix)).map((task) => taskHtml(task, labels)).join('')
  const hoeren = of('hoeren')
  return page(
    lang,
    `${labels.questions}: ${form.form.title}`,
    `${heading(form.form, labels.questions)}
${hoeren ? `<h2 lang="de">Hören</h2><p>${escape(labels.recordingsOnScreen)}</p>${hoeren}` : ''}
${of('lesen') ? `<h2 lang="de">Lesen</h2>${of('lesen')}` : ''}
${of('schreiben') ? `<h2 lang="de">Schreiben</h2>${of('schreiben')}` : ''}`,
  )
}

/** The answer key, a file of its own: the right answer of each number, and why. */
export function keyHtml(form: PrintForm, labels: PrintLabels, lang: string): string {
  const rows = (form.key ?? [])
    .map(({ explanation, number, right }) => `<tr><td>${number}</td><td>${de(right, 'strong')}</td><td>${de(explanation.german)}<br><span lang="en">${escape(explanation.english)}</span></td></tr>`)
    .join('')
  return page(lang, `${labels.key}: ${form.form.title}`, `${heading(form.form, labels.key)}<table><thead><tr><th>#</th><th>${escape(labels.key)}</th><th>${escape(labels.why)}</th></tr></thead><tbody>${rows}</tbody></table>`)
}

/**
 * The letter for a person to rate: its task, the letter, and the official criteria with nothing filled in. The grade by
 * AI only when the learner asks for it, and a name only when the learner writes one.
 */
export function letterHtml(letter: PrintLetter, name: null | string, labels: PrintLabels, lang: string): string {
  const criteria = Object.entries(schreibenCriteria) as [keyof typeof schreibenCriteria, number][]
  const sheet = `<table><thead><tr><th>${escape(labels.ratingSheet)}</th><th>${escape(labels.points)}</th></tr></thead><tbody>${criteria
    .map(([criterion, max]) => `<tr><td lang="de">${escape(germanCriteria[criterion])}</td><td><span class="blank"></span> / ${max}</td></tr>`)
    .join('')}<tr><th>${escape(labels.total)}</th><td><span class="blank"></span> / 20</td></tr></tbody></table>`
  const ai = letter.aiGrade
    ? `<h2>${escape(labels.aiGrade)}</h2><table><tbody>${criteria
        .map(([criterion, max]) => `<tr><td lang="de">${escape(germanCriteria[criterion])}</td><td>${letter.aiGrade!.criteria[criterion]} / ${max}</td></tr>`)
        .join('')}<tr><th>${escape(labels.total)}</th><td>${letter.aiGrade.points} / 20</td></tr></tbody></table>`
    : ''
  const who = name?.trim() ? `<p>${escape(labels.name)}: ${escape(name.trim())}</p>` : ''
  return page(lang, labels.letter, `<h1>${escape(labels.letter)}</h1>${who}${taskHtml(letter.task, labels)}<h2>${escape(labels.letter)}</h2><div class="text">${paragraphs(letter.text)}</div><h2>${escape(labels.ratingSheet)}</h2>${sheet}${ai}`)
}
