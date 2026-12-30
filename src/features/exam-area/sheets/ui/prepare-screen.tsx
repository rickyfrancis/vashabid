'use client'

import { ChevronLeft, ExternalLink } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from 'react'

import { Button, Card } from '@/components/ui'
import { useRouter } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'
import { useFirstMistake } from '../../form-field'
import { maxLengths } from '../input'
import type { SheetLook } from '../looks'
import { partsSummary } from '../parts-summary'
import type { PreparedField, PreparedSave, PreparedTest } from '../prepared'
import { listPreparedTest, savePreparedTest } from '../prepared-actions'
import { sourceOf } from '../source'
import { questionsOf, sheetAreas, sheetParts, type SheetPart, type SheetQuestion } from '../table'
import { Paper } from './paper'
import { QuestionRow } from './question-row'
import { SheetIsOpen, SheetLayout, StepHeading } from './sheet-layout'
import { SheetLink } from './sheet-link'
import { Area, TextField } from './start-screen'
import { useIsReady } from './use-is-ready'

/** A test as it is entered or changed; `id` null for a new one. `key`: the right letter by number. */
interface Draft {
  entry: string
  id: null | number
  key: Record<string, string>
  name: string
  parts: SheetPart[]
}

const newDraft: Draft = { entry: '', id: null, key: {}, name: '', parts: [] }

const draftOf = ({ address, id, key, name, parts }: PreparedTest): Draft => ({
  entry: address,
  id,
  key: Object.fromEntries(Object.entries(key).flatMap(([number, known]) => ('right' in known ? [[number, known.right]] : []))),
  name,
  parts,
})

const sameAsOf = (entry: string, name: string) => sourceOf(entry, name.trim())?.sameAs ?? null

/**
 * Where an admin prepares tests from outside for the learners of the exam (#261): link or book, name and parts, then the
 * right answers on the answer sheet. A question left empty is asked in a learner's check as any other.
 */
export function PrepareScreen({ look, tests }: { look: SheetLook; tests: PreparedTest[] }) {
  const t = useTranslations('ExamSheets.prepare')
  const bar = useTranslations('ExamSheets.bar')
  const [draft, setDraft] = useState<Draft>(newDraft)
  /** Which form this is, so that each choice starts a new one. */
  const [round, setRound] = useState(0)
  const [isMarking, setIsMarking] = useState(false)
  const [saved, setSaved] = useState<null | string>(null)
  const isOpen = useRef(false)
  const form = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const move = useRef<'form' | 'status' | null>(null)

  useEffect(() => {
    isOpen.current = true
    return () => {
      isOpen.current = false
    }
  }, [])

  // What was tapped is gone: the focus goes to what took its place.
  useEffect(() => {
    if (move.current === 'form') form.current?.querySelector<HTMLElement>('h2')?.focus()
    if (move.current === 'status') status.current?.focus()
    move.current = null
  }, [round, isMarking, saved])

  function choose(next: Draft) {
    move.current = 'form'
    setSaved(null)
    setDraft(next)
    setRound((count) => count + 1)
  }

  function finish(name: string) {
    move.current = 'status'
    setSaved(name)
    setDraft(newDraft)
    setRound((count) => count + 1)
    setIsMarking(false)
  }

  return (
    <div className="as-screen">
      {/* Above the form it begins where the form does; above the sheet it has the sheet's width. */}
      <div className={isMarking ? 'as-bar' : 'as-bar mx-auto w-full max-w-2xl'}>
        <div className="as-bar-title">
          <SheetLink className="as-back gap-1 font-semibold text-foreground underline underline-offset-4" href={examPath('dtz-b1', 'practise', 'sheets')}>
            <ChevronLeft aria-hidden="true" size={18} />
            {bar('back')}
          </SheetLink>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{t('title')}</h1>
        </div>
      </div>
      {isMarking ? (
        <SheetIsOpen value={isOpen}>
          <div className="as-app">
            <MarkKey
              draft={draft}
              look={look}
              onBack={() => {
                move.current = 'form'
                setIsMarking(false)
              }}
              onChange={setDraft}
              onSaved={() => finish(draft.name.trim())}
            />
          </div>
        </SheetIsOpen>
      ) : (
        <div className="mx-auto w-full max-w-2xl space-y-6 pb-10">
          <p className="leading-7 text-muted">{t('intro')}</p>
          <p className="font-semibold text-foreground focus:outline-none" ref={status} role="status" tabIndex={-1}>{saved ? t('saved', { name: saved }) : null}</p>
          <div ref={form}>
            <DetailsForm
              draft={draft}
              key={round}
              onCancel={() => choose(newDraft)}
              onChange={setDraft}
              onNext={() => {
                setSaved(null)
                setIsMarking(true)
              }}
              onOther={(test) => choose(draftOf(test))}
              tests={tests}
            />
          </div>
          <Tests onChange={(test) => choose(draftOf(test))} tests={tests} />
        </div>
      )}
    </div>
  )
}

/** Link or book, name and parts: the start form without the head. */
function DetailsForm({ draft, onCancel, onChange, onNext, onOther, tests }: {
  draft: Draft
  onCancel: () => void
  onChange: (draft: Draft) => void
  onNext: () => void
  onOther: (test: PreparedTest) => void
  tests: PreparedTest[]
}) {
  const t = useTranslations('ExamSheets.prepare')
  const start = useTranslations('ExamSheets.form')
  const id = useId()
  const [wrong, setWrong] = useState<null | { errors: Partial<Record<PreparedField, true>>; other?: PreparedTest }>(null)
  const isReady = useIsReady()
  const form = useFirstMistake(wrong)
  const errors = wrong?.errors ?? {}
  const editing = tests.find((test) => test.id === draft.id)

  function submit(event: FormEvent) {
    event.preventDefault()
    const name = draft.name.trim()
    const sameAs = sameAsOf(draft.entry, name)
    const found: Partial<Record<PreparedField, true>> = {}
    if (name === '' || name.length > maxLengths.name) found.name = true
    if (sameAs === null) found.entry = true
    if (draft.parts.length === 0) found.parts = true
    const other = sameAs === null ? undefined : tests.find((test) => test.id !== draft.id && sameAsOf(test.address, test.name) === sameAs)
    if (Object.keys(found).length > 0 || other) setWrong({ errors: found, other })
    else onNext()
  }

  const choose = (chosen: readonly SheetPart[], on: boolean) =>
    onChange({ ...draft, parts: sheetParts.filter((part) => (chosen.includes(part) ? on : draft.parts.includes(part))) })

  return (
    <Card aria-labelledby={`${id}-title`} className="p-4" role="region">
      <form className="space-y-5" noValidate onSubmit={submit} ref={form}>
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-semibold text-foreground focus:outline-none" id={`${id}-title`} tabIndex={-1}>
            {editing ? t('change', { name: editing.name }) : t('new')}
          </h2>
          {editing ? <Button onClick={onCancel} variant="secondary">{t('cancel')}</Button> : null}
        </div>
        <TextField autoComplete="off" error={errors.entry ? start('invalid.entry') : undefined} hint={start('entryHint')} id={`${id}-entry`} label={start('entry')} onChange={(event) => onChange({ ...draft, entry: event.target.value })} value={draft.entry} />
        <TextField autoComplete="off" error={errors.name ? start('invalid.name', { max: maxLengths.name }) : undefined} hint={start('nameHint')} id={`${id}-name`} label={start('name')} onChange={(event) => onChange({ ...draft, name: event.target.value })} value={draft.name} />
        <div className="space-y-3">
          <p className="font-semibold text-foreground">{t('parts')}</p>
          {sheetAreas.map((area, index) => (
            <Area area={area} chosen={draft.parts} errorId={errors.parts && index === 0 ? `${id}-parts-error` : undefined} key={area} onChoose={choose} />
          ))}
          {errors.parts ? <p className="text-sm font-semibold text-error dark:text-accent-300" id={`${id}-parts-error`} role="alert">{start('invalid.parts')}</p> : null}
        </div>
        {wrong?.other ? (
          <div className="space-y-2">
            <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('exists', { name: wrong.other.name })}</p>
            <Button onClick={() => onOther(wrong.other!)} variant="secondary">{t('changeName', { name: wrong.other.name })}</Button>
          </div>
        ) : null}
        <Button className="w-full" disabled={!isReady} size="lg" type="submit">{t('next')}</Button>
      </form>
    </Card>
  )
}

/** The prepared tests, to change or to take from the list and back. Nothing is deleted here. */
function Tests({ onChange, tests }: { onChange: (test: PreparedTest) => void; tests: PreparedTest[] }) {
  const t = useTranslations('ExamSheets.prepare')
  const router = useRouter()
  const titleId = useId()
  const [hasFailed, setHasFailed] = useState(false)
  const [isListing, start] = useTransition()
  const isReady = useIsReady()

  const list = ({ id, unlisted }: PreparedTest) =>
    start(async () => {
      const kept = await listPreparedTest(id, unlisted).catch(() => false)
      setHasFailed(!kept)
      if (kept) router.refresh()
    })

  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('tests')}</h2>
      {tests.length === 0 ? <p className="text-muted">{t('none')}</p> : null}
      {hasFailed ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('failed')}</p> : null}
      <ul className="space-y-3">
        {tests.map((test) => (
          <li key={test.id}>
            <Card className="space-y-3 p-4">
              <p className="min-w-0">
                <span className="block break-words text-lg font-semibold text-foreground">{test.name}</span>
                <span className="block text-sm text-muted" lang="de">{partsSummary(test.parts)}</span>
                {test.unlisted ? <span className="block text-sm font-semibold text-foreground">{t('unlisted')}</span> : null}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button aria-label={t('changeName', { name: test.name })} disabled={!isReady} onClick={() => onChange(test)} size="lg" variant="secondary">{t('changeButton')}</Button>
                <Button aria-label={t(test.unlisted ? 'putName' : 'takeName', { name: test.name })} disabled={!isReady || isListing} onClick={() => list(test)} size="lg" variant="ghost">
                  {t(test.unlisted ? 'put' : 'take')}
                </Button>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The right answers on the answer sheet: a tap crosses the right box, another one takes it off again. */
function MarkKey({ draft, look, onBack, onChange, onSaved }: { draft: Draft; look: SheetLook; onBack: () => void; onChange: (draft: Draft) => void; onSaved: () => void }) {
  const t = useTranslations('ExamSheets.prepare')
  const bar = useTranslations('ExamSheets.bar')
  const router = useRouter()
  const [problem, setProblem] = useState<null | string>(null)
  const [isSaving, start] = useTransition()
  const [isChanged, setIsChanged] = useState(false)
  const questions = questionsOf(draft.parts)
  const marked = questions.filter(({ number }) => draft.key[number]).length
  const source = sourceOf(draft.entry, draft.name)

  // Forty-five taps are a lot to lose to a slip of the finger.
  useEffect(() => {
    if (!isChanged) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [isChanged])

  function tap(number: number, letter: string) {
    if (isSaving) return
    const key = { ...draft.key }
    if (key[number] === letter) delete key[number]
    else key[number] = letter
    setIsChanged(true)
    onChange({ ...draft, key })
  }

  const save = () =>
    start(async () => {
      const { entry, id, key, name, parts } = draft
      // Only the numbers of the parts that are on the sheet are said anything of.
      const marks = Object.fromEntries(questions.flatMap(({ number }) => (key[number] ? [[number, key[number]]] : [])))
      const reply = await savePreparedTest(id, { entry, key: marks, name, parts }).catch((): PreparedSave | { kind: 'failed' } => ({ kind: 'failed' }))
      if (reply.kind !== 'saved') {
        setProblem(reply.kind === 'exists' ? t('takenAlready') : t(reply.kind === 'gone' ? 'gone' : 'failed'))
        return
      }
      router.refresh()
      onSaved()
    })

  const row = (question: SheetQuestion) => (
    <QuestionRow box={(letter) => ({ disabled: false, state: draft.key[question.number] === letter ? 'crossed' : 'empty' })} onTap={(letter) => tap(question.number, letter)} question={question} />
  )

  const info = (
    <>
      <StepHeading>{t('next')}</StepHeading>
      <p className="break-words font-semibold">{draft.name}</p>
      <p className="leading-7 text-muted">{t('how')}</p>
      {draft.id === null ? null : <p className="leading-7 text-muted">{t('rescore')}</p>}
      {source && source.source !== 'book' ? (
        <a className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4" href={source.address} rel="noopener noreferrer" target="_blank">
          {bar('source')}
          <ExternalLink aria-hidden="true" size={16} />
          <span className="sr-only"> ({bar('newTab')}: {draft.name})</span>
        </a>
      ) : null}
    </>
  )

  const dock = (
    <>
      <div className="as-dock-line">
        <span className="font-semibold">{t('marked', { marked, total: questions.length })}</span>
      </div>
      {problem ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button disabled={isSaving} onClick={save} size="lg">{t(isSaving ? 'saving' : 'save')}</Button>
        <Button disabled={isSaving} onClick={onBack} size="lg" variant="secondary">{t('back')}</Button>
      </div>
    </>
  )

  return (
    <SheetLayout dock={dock} info={info}>
      <Paper look={look} parts={draft.parts} row={row} signedAt={null} />
    </SheetLayout>
  )
}
