'use client'

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

import { siteDay, type Day } from '../../days'
import type { SheetLook } from '../looks'
import { questionsOf, sheetAreas, type SheetArea, type SheetPart, type SheetQuestion } from '../table'
import type { SheetHeader } from '../types'
import { Box } from './box'
import { german, germanDay } from './german'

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
      {german.correct} <Box state="filled" /> {german.correctThen} <Box state="crossed" />
    </div>
  )
}

/** A page of the sheet: an area of questions, or Schreiben. */
export type SheetPage = SheetArea | 'schreiben'

/** The pages a sheet of these parts has, in the exam's order. */
export function pagesOf(parts: readonly SheetPart[], hasLetter: boolean): SheetPage[] {
  const questions = questionsOf(parts)
  const areas: SheetPage[] = sheetAreas.filter((each) => questions.some((question) => question.area === each))
  return hasLetter ? [...areas, 'schreiben'] : areas
}

/**
 * The sheet: its head, and the questions of the parts that were picked, one area at a time. The signature is a tap on
 * the line, which folds the head to one line.
 */
export function Paper({ header, look, number, onPage, onSign, parts, row, signedAt, writing }: {
  header: SheetHeader & { day: Day }
  look: SheetLook
  number: string
  /** Told of the page that is turned to; the first is in view before. */
  onPage?: (page: SheetPage) => void
  /** Where the sheet can still be signed. */
  onSign?: () => void
  parts: readonly SheetPart[]
  row: (question: SheetQuestion) => ReactNode
  signedAt: null | string
  /** The page of Schreiben (#260): what stands on the paper, and what is above it, such as the task. */
  writing?: { above?: ReactNode; page: ReactNode }
}) {
  const questions = questionsOf(parts)
  const areas = pagesOf(parts, Boolean(writing))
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
  const area = chosen ?? areas[0]
  const teile = parts.filter((part) => part.startsWith(`${area}-`))
  const isFirst = area === areas[0]
  const fullName = [header.firstName, header.surname].filter(Boolean).join(' ')
  const signature = signedAt === null ? '' : [germanDay(siteDay(new Date(signedAt))), fullName].filter(Boolean).join(', ')

  return (
    <>
      {areas.length > 1 ? (
        <div className="as-tabs" lang="de">
          {areas.map((each) => (
            <button aria-pressed={each === area} key={each} onClick={() => { setChosen(each); onPage?.(each) }} type="button">{each === 'schreiben' ? german.writingPage : german.areas[each]}</button>
          ))}
        </div>
      ) : null}
      {area === 'schreiben' ? writing?.above : null}
      {/* A new paper for each page: Chromium may lay nothing out in a container of queries whose page is changed in
          place inside a fieldset (#257), and Schreiben was then empty on a narrow screen (#260). */}
      <section aria-label={german.sheet} className="as-paper" data-look={look} key={area} lang="de">
        <div className="as-phead">
          <b>{german.exam}</b>
          <i>{german.sheet}</i>
        </div>
        <div className="as-body">
          {/* The page of Schreiben has the head's fields again, as the exam's sheet has on each of its pages. */}
          {!isFirst && area !== 'schreiben' ? null : signedAt !== null && !unfolded ? (
            <div className="as-fold">
              <span>
                <b>{[header.surname, header.firstName].filter(Boolean).join(', ')}</b>
                {[`Nr. ${number}`, germanDay(header.day), header.town].filter(Boolean).map((text) => ` · ${text}`)}
              </span>
              <button className="as-link" onClick={() => setUnfolded(true)} ref={unfold} type="button">{german.showHead}</button>
            </div>
          ) : !isFirst ? (
            <Who header={header} number={number} />
          ) : (
            <>
              <Who header={header} number={number} />
              <div className="as-box">
                <p>{german.declaration}</p>
                {signedAt === null && onSign ? (
                  <button aria-label={german.sign} className="as-sign" onClick={sign} ref={line} type="button">&nbsp;</button>
                ) : (
                  <div className="as-sign">{signature}</div>
                )}
                <div>{german.signature}</div>
              </div>
              <HowTo />
            </>
          )}
          <h2 className="as-section">{german.written}</h2>
          {area === 'schreiben' ? writing?.page : (
            <div className="as-grid">
              <h3>{german.areas[area]}</h3>
              <div className="as-cols">
                {teile.map((part) => {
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
          )}
          {!isFirst && area !== 'schreiben' ? <HowTo /> : null}
        </div>
      </section>
    </>
  )
}
