'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useId, useState, type FormEvent } from 'react'

import { Button, Card, Input } from '@/components/ui'
import { levelAreaPoints } from '@/features/exam/scoring'
import { criteria, germanCriteria, type Criterion } from '../grade'
import { MAX_NOTE_LENGTH } from '../letter'
import { problemOf, RequestProblem, type Problem } from '../request-problem'
import { enterPersonPoints } from '../requests'
import type { LetterView, WritingView } from '../types'
import { MAX_NAME_LENGTH } from '../../results/paper'
import { raterRoles, type PersonPointsView, type RaterRole } from './points'
import { sheetText, type Words } from './sheet'

const MAX = levelAreaPoints.schreiben.max
const signed = (number: number) => (number > 0 ? `+${number}` : String(number))

/**
 * For a letter that is handed in (#157): the points a person gave it beside the AI's grade, a sheet to give to a person,
 * and a form to enter their points.
 */
export function ForAPerson({ account, letter, onView, task }: { account: number; letter: LetterView; onView: (view: null | WritingView) => void; task: WritingView['task'] }) {
  return (
    <div className="space-y-3">
      {letter.personPoints ? <PersonPoints points={letter.personPoints} /> : null}
      <GiveToPerson letter={letter} task={task} />
      <EnterPoints account={account} letter={letter} onView={onView} task={task.id} />
    </div>
  )
}

/** A person's points, criterion by criterion, beside the AI's and the difference. */
export function PersonPoints({ points }: { points: PersonPointsView }) {
  const t = useTranslations('ExamWriting.forPerson.points')
  const roles = useTranslations('ExamWriting.forPerson.roles')
  const names = useTranslations('ExamWriting.grade.criteria')
  const titleId = useId()
  const hasAi = points.ai !== null
  return (
    <Card aria-labelledby={titleId} className="space-y-3 p-5" role="region">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('title')}</h2>
        <p className="mt-1 text-lg font-semibold">{t('total', { max: MAX, points: points.points })}</p>
        <p className="text-muted">{t('by', { role: roles(points.role) })}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="text-sm text-muted">
              <th className="py-1 font-normal" scope="col">{t('criterion')}</th>
              <th className="py-1 pl-4 text-right font-normal" scope="col">{t('person')}</th>
              {hasAi ? (
                <>
                  <th className="py-1 pl-4 text-right font-normal" scope="col">{t('ai')}</th>
                  <th className="py-1 pl-4 text-right font-normal" scope="col">{t('difference')}</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {points.criteria.map(({ ai, criterion, difference, note, points: given }) => (
              <tr key={criterion}>
                <th className="py-2 pr-2 font-normal" scope="row">
                  {names(criterion)}
                  {note ? <span className="block text-sm text-muted" lang="de">{note}</span> : null}
                </th>
                <td className="py-2 pl-4 text-right tabular-nums">{given}</td>
                {hasAi ? (
                  <>
                    <td className="py-2 pl-4 text-right tabular-nums">{ai ?? t('none')}</td>
                    <td className={difference ? 'py-2 pl-4 text-right font-semibold tabular-nums' : 'py-2 pl-4 text-right text-muted tabular-nums'}>
                      {difference === null ? t('none') : signed(difference)}
                    </td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">{t('count')}</p>
    </Card>
  )
}

/** The letter for a person: as text to copy, or as a page to print, with the grade and a name only if the learner wants. */
function GiveToPerson({ letter, task }: { letter: LetterView; task: WritingView['task'] }) {
  const t = useTranslations('ExamWriting.forPerson')
  const words = useTranslations('ExamWriting') as unknown as Words
  const locale = useLocale()
  const [withGrade, setWithGrade] = useState(false)
  const [name, setName] = useState('')
  const [copied, setCopied] = useState<'copied' | 'copyFailed' | null>(null)
  const hasGrade = Boolean(letter.grade && letter.grade.zero !== 'too-short')
  const grade = withGrade && hasGrade
  const query = new URLSearchParams({ ...(grade && { grade: 'yes' }), ...(name.trim() && { name: name.trim() }) }).toString()
  const sheet = { grade: letter.grade, task: { points: task.points, situation: task.situation }, text: letter.text }

  async function copy() {
    try {
      await navigator.clipboard.writeText(sheetText(sheet, { grade, name: name.trim() || null, words }))
      setCopied('copied')
    } catch {
      setCopied('copyFailed')
    }
  }

  return (
    <details className="rounded-2xl border border-border bg-surface px-5">
      <summary className="cursor-pointer py-4 text-lg font-semibold text-brand-700 dark:text-brand-300">{t('title')}</summary>
      <div className="space-y-4 pb-5">
        <p className="leading-7 text-muted">{t('intro')}</p>
        {hasGrade ? (
          <label className="flex min-h-11 items-center gap-3">
            <input checked={withGrade} className="size-5" onChange={(event) => setWithGrade(event.target.checked)} type="checkbox" />
            {t('withGrade')}
          </label>
        ) : null}
        <label className="block text-sm font-semibold text-foreground">
          {t('name')}
          <Input autoComplete="off" className="mt-1 font-normal" maxLength={MAX_NAME_LENGTH} onChange={(event) => setName(event.target.value)} value={name} />
          <span className="mt-1 block font-normal text-muted">{t('nameHint')}</span>
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button onClick={copy} size="lg" variant="secondary">{t('copy')}</Button>
          <a
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-brand-700 px-4 font-semibold text-white hover:bg-brand-800 dark:bg-brand-300 dark:text-brand-950"
            href={`/${locale}/exam/practise/writing/sheet/${letter.id}${query ? `?${query}` : ''}`}
            rel="noopener"
            target="_blank"
          >
            {t('open')}
          </a>
        </div>
        <p className="text-muted" role="status">{copied ? t(copied) : null}</p>
      </div>
    </details>
  )
}

type Entered = { notes: Record<Criterion, string>; points: Record<Criterion, null | number>; role: null | RaterRole }

/** Enters the points somebody gave the letter: 0 to 5 for each criterion, a note if they like, and their role, never a name. */
function EnterPoints({ account, letter, onView, task }: { account: number; letter: LetterView; onView: (view: null | WritingView) => void; task: number }) {
  const t = useTranslations('ExamWriting.forPerson')
  const names = useTranslations('ExamWriting.grade.criteria')
  const before = letter.personPoints
  const [entered, setEntered] = useState<Entered>(() => ({
    notes: Object.fromEntries(criteria.map((criterion) => [criterion, before?.criteria.find((each) => each.criterion === criterion)?.note ?? ''])) as Entered['notes'],
    points: Object.fromEntries(criteria.map((criterion) => [criterion, before?.criteria.find((each) => each.criterion === criterion)?.points ?? null])) as Entered['points'],
    role: before?.role ?? null,
  }))
  const [state, setState] = useState<'busy' | 'idle' | 'not-taken' | 'saved' | Problem>('idle')
  const isComplete = entered.role !== null && criteria.every((criterion) => entered.points[criterion] !== null)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!isComplete) return
    setState('busy')
    try {
      const answer = await enterPersonPoints(account, task, letter.id, entered)
      setState(answer.kind)
      if (answer.kind === 'saved') onView(answer.view)
    } catch (error) {
      setState(problemOf(error))
    }
  }

  return (
    <details className="rounded-2xl border border-border bg-surface px-5">
      <summary className="cursor-pointer py-4 text-lg font-semibold text-brand-700 dark:text-brand-300">{t('enter.title')}</summary>
      <form className="space-y-4 pb-5" onSubmit={save}>
        <p className="leading-7 text-muted">{t('enter.intro')}</p>
        {criteria.map((criterion) => {
          const label = `${names(criterion)} (${germanCriteria[criterion]})`
          return (
            <div className="space-y-2" key={criterion}>
              <label className="block text-sm font-semibold text-foreground">
                {t('enter.points', { criterion: label })}
                <select
                  className="mt-1 block min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 font-normal"
                  onChange={(event) => setEntered((now) => ({ ...now, points: { ...now.points, [criterion]: event.target.value === '' ? null : Number(event.target.value) } }))}
                  required
                  value={entered.points[criterion] ?? ''}
                >
                  <option value="">–</option>
                  {[5, 4, 3, 2, 1, 0].map((points) => <option key={points} value={points}>{points}</option>)}
                </select>
              </label>
              <label className="block text-sm font-semibold text-foreground">
                {t('enter.note', { criterion: names(criterion) })}
                <Input
                  autoComplete="off"
                  className="mt-1 font-normal"
                  maxLength={MAX_NOTE_LENGTH}
                  onChange={(event) => setEntered((now) => ({ ...now, notes: { ...now.notes, [criterion]: event.target.value } }))}
                  value={entered.notes[criterion]}
                />
              </label>
            </div>
          )
        })}
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold text-foreground">{t('enter.role')}</legend>
          {raterRoles.map((role) => (
            <label className="flex min-h-11 items-center gap-3" key={role}>
              <input checked={entered.role === role} className="size-5" name={`role-${letter.id}`} onChange={() => setEntered((now) => ({ ...now, role }))} required type="radio" value={role} />
              {t(`roles.${role}`)}
            </label>
          ))}
        </fieldset>
        <Button className="w-full" disabled={state === 'busy'} size="lg" type="submit">{t('enter.save')}</Button>
        <div role="status">{state === 'saved' ? <p className="font-semibold">{t('enter.saved')}</p> : null}</div>
        {state === 'not-taken' ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('enter.failed')}</p> : null}
        {state !== 'idle' && state !== 'busy' && state !== 'saved' && state !== 'not-taken' ? <RequestProblem problem={state} /> : null}
      </form>
    </details>
  )
}
