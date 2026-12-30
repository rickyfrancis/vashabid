'use client'

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

import { siteDay, type Day } from '../../days'
import type { SheetLook } from '../looks'
import { questionsOf, sheetAreas, type SheetArea, type SheetPart, type SheetQuestion } from '../table'
import type { SheetHeader } from '../types'
import { Box } from './box'
import { german, germanDay } from './german'
import { PrintCopy, useHasPrinted } from './print-copy'

/** How wide each Teil is on the exam's sheet, in twelfths. */
const spans: Record<SheetPart, number> = { 'hoeren-1': 3, 'hoeren-2': 3, 'hoeren-3': 3, 'hoeren-4': 3, 'lesen-1': 4, 'lesen-2': 8, 'lesen-3': 4, 'lesen-4': 4, 'lesen-5': 4 }
/** The Teile whose questions stand in pairs: richtig/falsch and a b c by turns. */
const paired: readonly SheetPart[] = ['hoeren-3', 'lesen-3']

const Cells = ({ groups }: { groups: string[] }) => (
  <div aria-hidden="true" className="as-cells">
    {groups.map((group, at) => (
      <Fragment key={at}>
        {at > 0 ? <em>–</em> : null}
        {[...group].map((character, index) => <span key={index}>{character.trim()}</span>)}
      </Fragment>
    ))}
  </div>
)

function Who({ header, number }: { header: SheetHeader & { day: Day }; number: string }) {
  const dayGroups = (day: string) => (day ? day.split('-') : ['    ', '  ', '  '])
  return (
    <dl className="as-who">
      <dt>{german.name}</dt>
      <dd><div className="as-value">{header.surname}</div></dd>
      <dt>{german.firstName}</dt>
      <dd><div className="as-value">{header.firstName}</div></dd>
      <dt>{german.number}</dt>
      <dd><span className="sr-only">{number}</span><Cells groups={[number]} /></dd>
      <dt>{german.birthDate}</dt>
      <dd><span className="sr-only">{header.birthDate ? germanDay(header.birthDate) : ''}</span><Cells groups={dayGroups(header.birthDate)} /></dd>
      <dt>{german.day}</dt>
      <dd><span className="sr-only">{germanDay(header.day)}</span><Cells groups={[...dayGroups(header.day), 'X']} /></dd>
      <dt>{german.centre}</dt>
      <dd><div className="as-value">{header.centre}</div></dd>
      <dt>{german.town}</dt>
      <dd><div className="as-value">{header.town}</div></dd>
    </dl>
  )
}

/** The five ways the exam's sheet shows how not to mark a box; the last is a dot. */
const wrongMarks = ['M1 14l9 8M9 13L2 23', 'M-1-1L25 25M25-1L-1 25', 'M8 8l8 8M16 8l-8 8', 'M6 12l5 6L22 1', 'M12 10a2 2 0 1 0 .1 0z']

function HowTo() {
  const [before, black, or, blue, after] = german.pens
  return (
    <div className="as-box as-how">
      {before}<b>{black}</b>{or}<b>{blue}</b>{after}
      <div>
        <b>{german.mark} <Box state="crossed" /></b>
        <span>
          <u>{german.markNotWord}</u> {german.markNot}{' '}
          {wrongMarks.map((path) => (
            <svg aria-hidden="true" fill="none" key={path} stroke="var(--as-pen)" strokeWidth="2.2" viewBox="-2 -2 28 28">
              <rect height="18" stroke="#1c1c1c" strokeWidth="2" width="18" x="3" y="3" />
              <path d={path} />
            </svg>
          ))}
        </span>
      </div>
      {german.correct} <Box state="filled" />{' '}
      {/* On paper a line of its own: on one line the last box fell onto the next by itself (#261). */}
      <span className="as-then">{german.correctThen} <Box state="crossed" /></span>
    </div>
  )
}

/** A page of the sheet: an area of questions, or Schreiben. */
export type SheetPage = SheetArea | 'schreiben'

/** The pages a sheet of these parts has, in the exam's order. */
export function pagesOf(parts: readonly SheetPart[], hasLetter: boolean): SheetPage[] {
  const areas: SheetPage[] = sheetAreas.filter((area) => parts.some((part) => part.startsWith(`${area}-`)))
  return hasLetter ? [...areas, 'schreiben'] : areas
}

/** Schreiben on a sheet (#260): the page as it is written on, what stands above it, such as the task, and as it prints. */
export interface Writing {
  above?: ReactNode
  page: ReactNode
  printed: ReactNode
}

/** What is on a sheet. */
interface Sheet {
  /** Left out, with `number`, for a sheet that is nobody's: the key of a prepared test (#261). Then it has no head. */
  header?: SheetHeader & { day: Day }
  look: SheetLook
  number?: string
  parts: readonly SheetPart[]
  /** The questions, where they are not the exam's own of these Teile: those of a mock exam of a shorter form (#261). */
  questions?: readonly SheetQuestion[]
  row: (question: SheetQuestion) => ReactNode
  signedAt: null | string
  writing?: Writing
}

const signatureOf = ({ header, signedAt }: Sheet) =>
  signedAt === null ? '' : [germanDay(siteDay(new Date(signedAt))), [header?.firstName, header?.surname].filter(Boolean).join(' ')].filter(Boolean).join(', ')

/** The head in full: who is examined, the declaration with its signature line, and how to mark. */
function Head({ sheet, signLine }: { sheet: Sheet & { header: SheetHeader & { day: Day }; number: string }; signLine?: ReactNode }) {
  return (
    <>
      <Who header={sheet.header} number={sheet.number} />
      <div className="as-box">
        <p>{german.declaration}</p>
        {signLine ?? <div className="as-sign">{signatureOf(sheet)}</div>}
        <div>{german.signature}</div>
      </div>
      <HowTo />
    </>
  )
}

/** The questions of one area of a sheet. */
function Questions({ area, parts, questions = questionsOf(parts), row }: Pick<Sheet, 'parts' | 'questions' | 'row'> & { area: SheetArea }) {
  return (
    <div className="as-grid">
      <h3>{german.areas[area]}</h3>
      <div className="as-cols">
        {parts.filter((part) => part.startsWith(`${area}-`)).map((part) => {
          const own = questions.filter((question) => question.part === part)
          const size = paired.includes(part) ? 2 : 1
          return (
            <section className="as-teil" data-kind={own[0].kind} key={part} style={{ flex: `${spans[part]} 1 ${(spans[part] / 12) * 100}%` }}>
              <h4>Teil {own[0].teil}</h4>
              {Array.from({ length: Math.ceil(own.length / size) }, (_, at) => (
                <div className="as-rows" key={at}>
                  {own.slice(at * size, (at + 1) * size).map((question) => <Fragment key={question.number}>{row(question)}</Fragment>)}
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}

/** The paper itself, with the bar of its title. */
function Leaf({ children, look }: { children: ReactNode; look: SheetLook }) {
  return (
    <section aria-label={german.sheet} className="as-paper" data-look={look} lang="de">
      <div className="as-phead">
        <b>{german.exam}</b>
        <i>{german.sheet}</i>
      </div>
      {children}
    </section>
  )
}

/**
 * The whole sheet as it is printed (#261): a page for each area and for Schreiben, the first with the head in full. The
 * page of Schreiben has the head's fields again, as on the screen. Nothing on it is for tapping.
 */
export function PrintedPaper(sheet: Sheet) {
  const { header, look, number, writing } = sheet
  return (
    <Leaf look={look}>
      {pagesOf(sheet.parts, Boolean(writing)).map((page, at) => (
        <div className="as-body as-page" data-page={page} key={page}>
          {!header || !number ? null : at === 0 ? <Head sheet={{ ...sheet, header, number }} /> : page === 'schreiben' ? <Who header={header} number={number} /> : null}
          <h2 className="as-section">{german.written}</h2>
          {page === 'schreiben' ? writing?.printed : <Questions area={page} parts={sheet.parts} questions={sheet.questions} row={sheet.row} />}
          {at > 0 && page !== 'schreiben' ? <HowTo /> : null}
        </div>
      ))}
    </Leaf>
  )
}

/**
 * The sheet on the screen: its head, and the questions of the parts that were picked, one area at a time. The signature
 * is a tap on the line, which folds the head to one line.
 */
export function Paper({ onPage, onSign, ...sheet }: Sheet & {
  /** Told of the page that is turned to; the first is in view before. */
  onPage?: (page: SheetPage) => void
  /** Where the sheet can still be signed. */
  onSign?: () => void
}) {
  const { header, look, number, parts, questions, row, signedAt, writing } = sheet
  const pages = pagesOf(parts, Boolean(writing))
  const hasPrinted = useHasPrinted()
  const [chosen, setChosen] = useState<null | SheetPage>(null)
  const [unfolded, setUnfolded] = useState(false)
  const unfold = useRef<HTMLButtonElement>(null)
  const line = useRef<HTMLButtonElement>(null)
  const hasSigned = useRef(false)
  // The signature line folds away under the finger: the focus goes to the way to see the head again. Where the
  // signature was not kept, the line is back, and a focus that went with the fold goes back to it.
  useEffect(() => {
    if (!hasSigned.current) return
    if (signedAt !== null) unfold.current?.focus({ preventScroll: true })
    else {
      hasSigned.current = false
      if (document.activeElement === document.body) line.current?.focus({ preventScroll: true })
    }
  }, [signedAt])
  const sign = () => {
    hasSigned.current = true
    onSign?.()
  }
  const page = chosen ?? pages[0]
  const isFirst = page === pages[0]
  // The page of Schreiben has the head's fields again, as the exam's sheet has on each of its pages.
  const hasHead = header !== undefined && number !== undefined && (isFirst || page === 'schreiben')
  const surnameFirst = [header?.surname, header?.firstName].filter(Boolean).join(', ')

  return (
    <>
      {pages.length > 1 ? (
        <div className="as-tabs" lang="de">
          {pages.map((each) => (
            <button aria-pressed={each === page} key={each} onClick={() => { setChosen(each); onPage?.(each) }} type="button">{each === 'schreiben' ? german.writingPage : german.areas[each]}</button>
          ))}
        </div>
      ) : null}
      {page === 'schreiben' ? writing?.above : null}
      <Leaf look={look}>
        <div className="as-body">
          {!hasHead ? null : signedAt !== null && !unfolded ? (
            <div className="as-fold">
              <span>
                {surnameFirst ? <><b>{surnameFirst}</b> · </> : null}
                {[`Nr. ${number}`, germanDay(header.day), header.town].filter(Boolean).join(' · ')}
              </span>
              <button className="as-link" onClick={() => setUnfolded(true)} ref={unfold} type="button">{german.showHead}</button>
            </div>
          ) : !isFirst ? (
            <Who header={header} number={number} />
          ) : (
            <Head
              sheet={{ ...sheet, header, number }}
              signLine={signedAt === null && onSign ? <button aria-label={german.sign} className="as-sign" onClick={sign} ref={line} type="button">&nbsp;</button> : undefined}
            />
          )}
          <h2 className="as-section">{german.written}</h2>
          {page === 'schreiben' ? writing?.page : <Questions area={page} parts={parts} questions={questions} row={row} />}
          {!isFirst && page !== 'schreiben' && header ? <HowTo /> : null}
        </div>
      </Leaf>
      {hasPrinted && header ? (
        <PrintCopy>
          <PrintedPaper {...sheet} />
        </PrintCopy>
      ) : null}
    </>
  )
}
