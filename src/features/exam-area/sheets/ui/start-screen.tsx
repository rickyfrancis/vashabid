'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition, type FormEvent, type InputHTMLAttributes } from 'react'

import { Button, buttonStyles, Card, Input } from '@/components/ui'
import { useRouter } from '@/features/i18n/navigation'
import { examPath } from '@/features/exams/paths'
import { asksLocationOn } from '@/lib/security-headers'
import { useFirstMistake } from '../../form-field'
import { useOwnPolicy } from '../../use-own-policy'
import { letterBackup } from '../../writing/letter-backup'
import { discardSheet, videoTitleOf } from '../actions'
import { maxLengths } from '../input'
import { partsSummary } from '../parts-summary'
import type { LetterTaskText } from '../letter-task'
import { sourceOf } from '../source'
import { sheetAreas, sheetParts, type SheetPart } from '../table'
import type { ListedTest, OpenSheet, PreparedOffer, SheetDetails, SheetStartPage, SheetTest, StartField } from '../types'
import { EmptySheet } from './empty-sheet'
import { LocationTown } from './location-town'
import { LetterFields } from './letter-fields'
import { longDay } from './long-day'
import { PreparedList } from './prepared-list'
import { SheetLink } from './sheet-link'
import { useBeginSheet } from './use-begin-sheet'
import { useIsReady } from './use-is-ready'

/** A test that is to be done again, with the parts it had. */
export interface Repeat {
  /** The last sheet had Schreiben, with these tasks (#260). */
  letter?: true
  letterTasks?: LetterTaskText[]
  parts: SheetPart[]
  test: SheetTest
}

const sheetHref = (sheet: number) => examPath('dtz-b1', 'practise', 'sheets', sheet)
const german = { hoeren: 'Hören', lesen: 'Lesen' } as const

/** Where a test from outside is entered or chosen again, with the open sheets and the tests done before (#256). */
export function StartScreen({ again, page }: { again?: Repeat; page: SheetStartPage }) {
  // Of a test taken from the list no new sheet is begun (#261).
  const [repeat, setRepeat] = useState<null | Repeat>(again && !again.test.unlisted ? again : null)
  const prepared = page.prepared ?? []
  const form = useRef<HTMLDivElement>(null)
  const chosen = useRef(false)
  useOwnPolicy(asksLocationOn)

  useEffect(() => {
    if (!chosen.current) return
    chosen.current = false
    form.current?.querySelector<HTMLElement>('h2')?.focus()
  }, [repeat])

  return (
    <>
      {page.open.length > 0 ? <OpenSheets sheets={page.open} /> : null}
      {prepared.length > 0 ? <PreparedList details={page.details} tests={prepared} /> : null}
      <div ref={form}>
        {/* A new form for each choice, so that it starts with what was chosen. */}
        <StartForm details={page.details} key={repeat ? `${repeat.test.id}` : 'new'} onOther={() => setRepeat(null)} prepared={prepared} repeat={repeat} />
      </div>
      {page.tests.length > 0 ? (
        <Earlier
          onRepeat={(test) => {
            chosen.current = true
            setRepeat({ letter: test.last.letter, letterTasks: test.letterTasks, parts: test.last.parts, test: test.test })
          }}
          tests={page.tests}
        />
      ) : null}
    </>
  )
}

function OpenSheets({ sheets }: { sheets: OpenSheet[] }) {
  const t = useTranslations('ExamSheets.open')
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('title')}</h2>
      <ul className="space-y-3">
        {sheets.map((sheet) => <OpenRow key={sheet.id} sheet={sheet} />)}
      </ul>
    </section>
  )
}

function OpenRow({ sheet: { handedIn, id, letter, parts, test } }: { sheet: OpenSheet }) {
  const t = useTranslations('ExamSheets.open')
  const router = useRouter()
  const [isAsking, setIsAsking] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  const [isDiscarding, start] = useTransition()
  const question = useRef<HTMLParagraphElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const hasPressed = useRef(false)

  // The button pressed is gone: the focus goes to the question, and back after a "no".
  useEffect(() => {
    if (!hasPressed.current) return
    hasPressed.current = false
    if (isAsking) question.current?.focus()
    else button.current?.focus()
  }, [isAsking])

  const ask = (asks: boolean) => {
    hasPressed.current = true
    setIsAsking(asks)
  }
  const discard = () =>
    start(async () => {
      const gone = await discardSheet(id).catch(() => false)
      setHasFailed(!gone)
      if (!gone) return
      // What this browser kept of its letter goes too: no page would show it again (#260).
      if (typeof gone === 'object') for (const kept of letterBackup.find(gone.account, { id: gone.letter })) letterBackup.drop(kept, kept.revision)
      router.refresh()
    })

  return (
    <li>
      <Card className="space-y-3 p-4">
        <p className="min-w-0">
          <span className="block text-lg font-semibold text-foreground [overflow-wrap:anywhere]">{test.name}</span>
          <span className="block text-sm text-muted" lang="de">{partsSummary(parts, letter)}</span>
        </p>
        {isAsking ? (
          <div className="space-y-2">
            <p className="font-semibold text-foreground focus:outline-none" ref={question} tabIndex={-1}>{t('question')}</p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={isDiscarding} onClick={discard} size="lg">{t('yes')}</Button>
              <Button disabled={isDiscarding} onClick={() => ask(false)} size="lg" variant="secondary">{t('no')}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <SheetLink aria-label={t(handedIn ? 'checkName' : 'goOnName', { name: test.name })} className={buttonStyles({ size: 'lg' })} href={sheetHref(id)}>
              {t(handedIn ? 'check' : 'goOn')}
            </SheetLink>
            <Button aria-label={t('discardName', { name: test.name })} onClick={() => ask(true)} ref={button} size="lg" variant="ghost">{t('discard')}</Button>
          </div>
        )}
        {hasFailed ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t('failed')}</p> : null}
      </Card>
    </li>
  )
}

function Earlier({ onRepeat, tests }: { onRepeat: (test: ListedTest) => void; tests: ListedTest[] }) {
  const t = useTranslations('ExamSheets.earlier')
  const locale = useLocale()
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2 className="font-display text-2xl font-semibold text-foreground" id={titleId}>{t('title')}</h2>
      <ul className="space-y-3">
        {tests.map((each) => (
          <li key={each.test.id}>
            <Card className="space-y-3 p-4">
              <p>
                <span className="block text-lg font-semibold text-foreground [overflow-wrap:anywhere]">{each.test.name}</span>
                <span className="block text-sm text-muted" lang="de">{partsSummary(each.last.parts, each.last.letter)}</span>
                <span className="block text-sm text-muted">
                  {each.last.total > 0 ? t('last', { date: longDay(each.last.day, locale), right: each.last.right, total: each.last.total }) : t('lastLetter', { date: longDay(each.last.day, locale) })}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {each.test.unlisted ? null : <Button aria-label={t('repeatName', { name: each.test.name })} onClick={() => onRepeat(each)} size="lg" variant="secondary">{t('repeat')}</Button>}
                <SheetLink aria-label={t('seeName', { name: each.test.name })} className={buttonStyles({ size: 'lg', variant: 'ghost' })} href={sheetHref(each.last.sheet)}>{t('see')}</SheetLink>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function TextField({ error, hint, id, label, ...props }: InputHTMLAttributes<HTMLInputElement> & { error?: string; hint?: string; id: string; label: string }) {
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ')
  return (
    <div className="space-y-1">
      <label className="block font-semibold text-foreground" htmlFor={id}>{label}</label>
      <Input aria-describedby={described || undefined} aria-invalid={error ? true : undefined} id={id} {...props} />
      {hint ? <p className="text-sm text-muted" id={`${id}-hint`}>{hint}</p> : null}
      {error ? <p className="text-sm font-semibold text-error dark:text-accent-300" id={`${id}-error`} role="alert">{error}</p> : null}
    </div>
  )
}

const detailFields = ['surname', 'firstName', 'birthDate', 'centre'] as const

const emptyTask = (): LetterTaskText => ({ points: ['', '', '', ''], situation: '' })

function StartForm({ details, onOther, prepared, repeat }: { details: SheetStartPage['details']; onOther: () => void; prepared: PreparedOffer[]; repeat: null | Repeat }) {
  const t = useTranslations('ExamSheets.form')
  const offer = useTranslations('ExamSheets.prepared')
  const id = useId()
  const [entry, setEntry] = useState('')
  /** `isSuggested`: the name is the video's title, which goes again with the video. */
  const [name, setName] = useState({ isSuggested: false, text: '' })
  /** The video of the link that is entered now; an answer about another is dropped. */
  const video = useRef<null | string>(null)
  const [parts, setParts] = useState<SheetPart[]>(repeat?.parts ?? [])
  const [hasLetter, setHasLetter] = useState(Boolean(repeat?.letter))
  const [tasks, setTasks] = useState<LetterTaskText[]>(() => repeat?.letterTasks ?? [emptyTask()])
  const [clock, setClock] = useState(false)
  const canClock = hasLetter || parts.some((part) => part.startsWith('lesen-'))
  const [head, setHead] = useState(details)
  const [isHeadShown, setIsHeadShown] = useState(() => detailFields.some((field) => !details[field]))
  const { begin, isStarting, result } = useBeginSheet()
  const isReady = useIsReady()
  const form = useFirstMistake(result?.kind === 'invalid' ? result : null)

  const errors: Partial<Record<StartField, true>> = result?.kind === 'invalid' ? result.errors : {}
  const errorOf = (field: StartField) =>
    errors[field] ? t(`invalid.${field}`, { max: field === 'name' || field === 'centre' || field === 'town' || field === 'surname' || field === 'firstName' ? maxLengths[field] : 0 }) : undefined

  /** What is ticked, as it is sent: the Teile, the letter tasks of Schreiben and the clock. */
  const picked = () => ({ ...(clock && canClock ? { clock: true } : {}), ...(hasLetter ? { letter: tasks } : {}), parts })

  function submit(event: FormEvent) {
    event.preventDefault()
    const input = repeat ? { ...head, ...picked(), test: repeat.test.id } : { ...head, ...picked(), entry, name: name.text }
    begin(input)
  }

  /** The prepared test of what is entered: the same video, page, or book and name (#261). */
  const sameAs = repeat ? null : (sourceOf(entry, name.text)?.sameAs ?? null)
  const offered = sameAs === null ? undefined : prepared.find(({ test }) => sourceOf(test.address, test.name)?.sameAs === sameAs)
  // With what is ticked for it (#260): the letter and the clock too. Where no Teil is ticked, the test's own.
  const take = () => offered && begin({ ...head, ...picked(), parts: parts.length > 0 ? parts : offered.parts, test: offered.test.id })

  /** For a link to a video, its title is asked for and put where no name has been typed (#257). */
  function changeEntry(value: string) {
    setEntry(value)
    const videoId = sourceOf(value)?.videoId ?? null
    if (videoId === video.current) return
    video.current = videoId
    setName((current) => (current.isSuggested ? { isSuggested: false, text: '' } : current))
    if (!videoId) return
    void videoTitleOf(videoId)
      .catch(() => null)
      .then((title) => {
        if (title && video.current === videoId) setName((current) => (current.text === '' ? { isSuggested: true, text: title } : current))
      })
  }

  const set = (field: keyof SheetDetails | 'town', value: string) => setHead((current) => ({ ...current, [field]: value }))
  const choose = (chosen: readonly SheetPart[], on: boolean) =>
    setParts((current) => sheetParts.filter((part) => (chosen.includes(part) ? on : current.includes(part))))

  // What was typed or ticked before the page was ready stands in the fields, and nothing has told React of it: it is
  // taken over here, before a render can put the old values back (#257).
  /* eslint-disable react-hooks/set-state-in-effect -- what the fields hold is known only once the page runs there */
  useLayoutEffect(() => {
    const written = (field: string) => (document.getElementById(`${id}-${field}`) as HTMLInputElement | null)?.value
    const link = written('entry')
    if (link) changeEntry(link)
    const typed = written('name')
    if (typed) setName({ isSuggested: false, text: typed })
    const ticked = (box: string) => (document.getElementById(`${id}-${box}`) as HTMLInputElement | null)?.checked
    setHasLetter((current) => ticked('letter') ?? current)
    setClock((current) => ticked('clock') ?? current)
    for (const field of [...detailFields, 'town'] as const) {
      const value = written(field)
      if (value !== undefined && value !== head[field]) set(field, value)
    }
    const boxes = (selector: string) => Array.from(form.current?.querySelectorAll<HTMLInputElement>(selector) ?? [])
    const changed = (box?: HTMLInputElement) => box !== undefined && box.checked !== box.defaultChecked
    const areaBoxes = boxes('input[data-area]')
    const partBoxes = boxes('input[data-part]')
    if (![...areaBoxes, ...partBoxes].some(changed)) return
    setParts(sheetParts.filter((part) => {
      const own = partBoxes.find((box) => box.dataset.part === part)
      const whole = areaBoxes.find((box) => part.startsWith(`${box.dataset.area}-`))
      // A Teil ticked by itself says more than "all of" its area. An unticked "all of" says nothing about the Teile that
      // stay ticked once one of them was unticked too.
      const isWhole = changed(whole) && (whole!.checked || !partBoxes.some((box) => box.dataset.part!.startsWith(`${whole!.dataset.area}-`) && changed(box)))
      return (changed(own) || !isWhole ? own : whole)?.checked
    }))
    // Once, for what the server's page holds: from here on every change is heard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */
  const detail = (field: keyof SheetDetails | 'town', props: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <TextField error={errorOf(field)} id={`${id}-${field}`} label={t(field)} onChange={(event) => set(field, event.target.value)} value={head[field]} {...props} />
  )

  return (
    <Card aria-labelledby={`${id}-title`} className="p-4" role="region">
      <form className="space-y-5" noValidate onSubmit={submit} ref={form}>
        <div className="space-y-2">
          <h2 className="font-display text-2xl font-semibold text-foreground [overflow-wrap:anywhere] focus:outline-none" id={`${id}-title`} tabIndex={-1}>
            {repeat ? t('again', { name: repeat.test.name }) : t('title')}
          </h2>
          {repeat ? <Button onClick={onOther} variant="secondary">{t('other')}</Button> : null}
        </div>
        {repeat ? null : (
          <>
            <TextField autoComplete="off" error={errorOf('entry')} hint={t('entryHint')} id={`${id}-entry`} label={t('entry')} onChange={(event) => changeEntry(event.target.value)} value={entry} />
            <TextField autoComplete="off" error={errorOf('name')} hint={t(name.isSuggested ? 'nameFromVideo' : 'nameHint')} id={`${id}-name`} label={t('name')} onChange={(event) => setName({ isSuggested: false, text: event.target.value })} value={name.text} />
            {/* There before its text is, so that a screen reader hears it arrive. */}
            <div role="status">
              {offered ? (
                <div className="space-y-2 rounded-xl border border-border p-3">
                  <p className="font-semibold text-foreground">{offer('offer', { name: offered.test.name })}</p>
                  <Button disabled={isStarting} onClick={take} size="lg" variant="secondary">{offer('take')}</Button>
                </div>
              ) : null}
            </div>
          </>
        )}

        <div className="space-y-3">
          <p className="font-semibold text-foreground" id={`${id}-parts`}>{t('parts')}</p>
          {sheetAreas.map((area, index) => (
            <Area area={area} chosen={parts} errorId={errors.parts && index === 0 ? `${id}-parts-error` : undefined} key={area} onChoose={choose} />
          ))}
          {errors.parts ? <p className="text-sm font-semibold text-error dark:text-accent-300" id={`${id}-parts-error`} role="alert">{t('invalid.parts')}</p> : null}
          <fieldset className="rounded-xl border border-border px-3 py-1">
            <legend className="px-1 font-semibold text-foreground" lang="de">Schreiben</legend>
            <label className={boxLabel}>
              <input checked={hasLetter} className={box} id={`${id}-letter`} onChange={(event) => setHasLetter(event.target.checked)} type="checkbox" />
              {t('letter.pick')}
            </label>
            {/* A repeat's tasks stand here already: what was typed into them before the page is ready would be lost. */}
            {hasLetter ? (
              <fieldset className="min-w-0" disabled={!isReady} role="presentation">
                <LetterFields error={errors.letter ? t('invalid.letter') : undefined} id={`${id}-task`} onChange={setTasks} tasks={tasks} />
              </fieldset>
            ) : null}
          </fieldset>
          {canClock ? (
            <div>
              <label className={boxLabel}>
                <input aria-describedby={`${id}-clock-hint`} checked={clock} className={box} id={`${id}-clock`} onChange={(event) => setClock(event.target.checked)} type="checkbox" />
                {t('clock')}
              </label>
              <p className="text-sm text-muted" id={`${id}-clock-hint`}>{t('clockHint')}</p>
            </div>
          ) : null}
        </div>

        <fieldset className="space-y-3">
          <legend className="font-semibold text-foreground">{t('head')}</legend>
          <p className="text-sm text-muted">{t('headHint')}</p>
          {isHeadShown || detailFields.some((field) => errors[field]) ? (
            <>
              {detail('surname', { autoComplete: 'family-name' })}
              {detail('firstName', { autoComplete: 'given-name' })}
              {detail('birthDate', { autoComplete: 'bday', type: 'date' })}
              {detail('centre', { autoComplete: 'off' })}
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words text-foreground">
                {[`${head.surname}, ${head.firstName}`, head.birthDate.split('-').reverse().join('.'), head.centre].join(' · ')}
              </p>
              <Button onClick={() => setIsHeadShown(true)} variant="secondary">{t('change')}</Button>
            </div>
          )}
          {detail('town', { autoComplete: 'address-level2' })}
          {/* The town found takes no one's typing away: it goes in only where the field is as it was at the tap. */}
          <LocationTown onFound={(found, before) => setHead((current) => (current.town === before ? { ...current, town: found } : current))} town={head.town} />
        </fieldset>

        <Button className="w-full transition-colors" disabled={!isReady || isStarting} size="lg" type="submit">{t(isStarting ? 'starting' : 'start')}</Button>
        <EmptySheet hasLetter={hasLetter} head={head} parts={parts} />
        {result && result.kind !== 'invalid' && result.kind !== 'video' ? <p className="text-sm font-semibold text-error dark:text-accent-300" role="alert">{t(result.kind)}</p> : null}
      </form>
    </Card>
  )
}

const box = 'size-5 shrink-0 accent-brand-700'
const boxLabel = 'flex min-h-11 cursor-pointer items-center gap-3 text-foreground'

/** One area's Teile to pick, or all of it at once. `errorId`: what is wrong with the parts, told and focused here. */
export function Area({ area, chosen, errorId, onChoose }: { area: (typeof sheetAreas)[number]; chosen: readonly SheetPart[]; errorId?: string; onChoose: (parts: readonly SheetPart[], on: boolean) => void }) {
  const t = useTranslations('ExamSheets.form')
  const names = useTranslations('ExamArea.practise.parts')
  const own = sheetParts.filter((part) => part.startsWith(`${area}-`))
  const picked = own.filter((part) => chosen.includes(part)).length
  const all = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (all.current) all.current.indeterminate = picked > 0 && picked < own.length
  }, [picked, own.length])

  return (
    <fieldset className="rounded-xl border border-border px-3 py-1">
      <legend className="px-1 font-semibold text-foreground" lang="de">{german[area]}</legend>
      <label className={`${boxLabel} font-semibold`}>
        <input aria-describedby={errorId} aria-invalid={errorId ? true : undefined} checked={picked === own.length} className={box} data-area={area} onChange={(event) => onChoose(own, event.target.checked)} ref={all} type="checkbox" />
        {t('all', { area: german[area] })}
      </label>
      {own.map((part, index) => (
        <label className={boxLabel} key={part}>
          <input checked={chosen.includes(part)} className={box} data-part={part} onChange={(event) => onChoose([part], event.target.checked)} type="checkbox" />
          <span>
            <span lang="de">Teil {index + 1}</span> · {names(part)}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
