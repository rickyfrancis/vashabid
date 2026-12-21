'use client'

import { Check, X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { Badge, Button } from '@/components/ds'
import type { StudyLetter } from '@/features/exam/study-types'
import { closingSection, openingSection, pointSection } from '../sections'
import { assembleItems, checkPlaced, places, shuffle, type Place, type Placed, type Verdict } from './assemble'

/** Tap a sentence, then tap where it belongs. Check says right or wrong in words; Again shuffles anew. */
export function AssembleMode({ letter, random }: { letter: StudyLetter; random: () => number }) {
  const t = useTranslations('ExamStudy')
  const items = assembleItems(letter)
  const byId = new Map(items.map((item) => [item.id, item]))
  const deal = () => shuffle(items, random).map(({ id }) => id)
  /** The order this round was dealt in. A sentence is found again by its number here: its id would tell its place. */
  const [dealt, setDealt] = useState(deal)
  const [pool, setPool] = useState(dealt)
  const focusKey = (id: string) => `pool:${dealt.indexOf(id)}`
  const [placed, setPlaced] = useState<Placed>({})
  const [selected, setSelected] = useState<null | string>(null)
  const [verdicts, setVerdicts] = useState<null | Verdict[]>(null)
  const [said, setSaid] = useState<ReactNode>('')
  /** Where the focus goes after the next render: a sentence of the pool, or the Check button. */
  const focus = useRef<null | string>(null)
  const root = useRef<HTMLElement>(null)

  // After each render that asked for it (a ref, not state: nothing is to be drawn again).
  useEffect(() => {
    if (focus.current === null) return
    root.current?.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focus.current)}"]`)?.focus()
    focus.current = null
  })

  const name = (place: Place) => (place === 'opening' ? t('placeOpening') : place === 'closing' ? t('placeClosing') : t('pointLabel', { n: String(place) }))
  const section = (place: Place) => (place === 'opening' ? openingSection : place === 'closing' ? closingSection : pointSection(place))
  const text = (id: string) => byId.get(id)?.german ?? ''
  const verdict = (id: string) => verdicts?.find((each) => each.id === id)
  /** The German of a sentence is said in German. */
  const german = { de: (chunks: ReactNode) => <span lang="de">{chunks}</span> }

  const select = (id: string) => {
    const now = selected === id ? null : id
    setSelected(now)
    setSaid(now ? t.rich('assembleSelected', { ...german, text: text(id) }) : '')
  }
  const put = (place: Place) => {
    if (!selected) return
    const at = pool.indexOf(selected)
    const rest = pool.filter((id) => id !== selected)
    setPlaced((now) => ({ ...now, [place]: [...(now[place] ?? []), selected] }))
    setPool(rest)
    setSaid(t.rich('assemblePlaced', { ...german, place: name(place), text: text(selected) }))
    setSelected(null)
    setVerdicts(null)
    focus.current = rest.length === 0 ? 'check' : focusKey(rest[Math.min(at, rest.length - 1)])
  }
  const takeBack = (place: Place, id: string) => {
    setPlaced((now) => ({ ...now, [place]: (now[place] ?? []).filter((each) => each !== id) }))
    setPool((now) => [...now, id])
    setSaid(t.rich('assembleTakenBack', { ...german, text: text(id) }))
    setVerdicts(null)
    focus.current = focusKey(id)
  }
  const check = () => {
    const result = checkPlaced(items, placed)
    const left = pool.length
    setVerdicts(result)
    setSaid(
      `${t('assembleScore', { placed: result.length, right: result.filter(({ right }) => right).length })}${left > 0 ? ` ${t('assembleLeft', { left })}` : ''}`,
    )
  }
  const again = () => {
    const next = deal()
    setDealt(next)
    setPool(next)
    setPlaced({})
    setSelected(null)
    setVerdicts(null)
    setSaid(t('assembleShuffled'))
  }
  const why = (each: Verdict) =>
    each.reason === 'place' ? t('assembleWrongPlace', { place: name(each.belongsIn) })
    : each.reason === 'order' ? t('assembleWrongOrder', { m: String(each.position.of), n: String(each.position.n), place: name(each.belongsIn) })
    : null
  const anyPlaced = pool.length < items.length

  return (
    <section aria-label={t('modes.assemble')} className="study-mode" ref={root}>
      <p className="ds-t-meta">{t('assembleIntro')}</p>
      <h3 className="study-mode-head" id="assemble-pool">{t('assemblePool')}</h3>
      {pool.length === 0 ? <p className="ds-t-meta">{t('assemblePoolEmpty')}</p> : null}
      <ul aria-labelledby="assemble-pool" className="study-assemble-pool" hidden={pool.length === 0}>
        {pool.map((id) => (
          <li key={id}>
            <button aria-pressed={selected === id} className="study-assemble-item" data-focus={focusKey(id)} lang="de" onClick={() => select(id)} type="button">{text(id)}</button>
          </li>
        ))}
      </ul>
      <div className="study-mode-actions">
        <Button data-focus="check" disabled={!anyPlaced} onClick={check}>{t('assembleCheck')}</Button>
        <Button onClick={again} variant="secondary">{t('assembleAgain')}</Button>
      </div>
      <p aria-live="polite" className="study-mode-said" role="status">{said}</p>
      <div className="study-mode-body">
        {places.map((place) => (
          <div aria-label={name(place)} className="study-mode-block" data-section={section(place)} key={place} role="group">
            <h3 className="study-mode-head">
              <span className="study-point-chip">{name(place)}</span>
              {typeof place === 'number' ? <> · <span lang="de">{letter.points[place - 1]}</span></> : null}
            </h3>
            {(placed[place] ?? []).length === 0 ? <p className="ds-t-meta">{t('placeEmpty')}</p> : null}
            <ol className="study-assemble-placed">
              {(placed[place] ?? []).map((id) => (
                <li key={id}>
                  <span lang="de">{text(id)}</span>
                  {verdict(id) ? (
                    <p className="study-assemble-why">
                      <Badge tone={verdict(id)!.right ? 'success' : 'danger'}>
                        {verdict(id)!.right ? <Check aria-hidden="true" className="ds-icon" /> : <X aria-hidden="true" className="ds-icon" />}
                        {verdict(id)!.right ? t('assembleRight') : t('assembleWrong')}
                      </Badge> {why(verdict(id)!)}
                    </p>
                  ) : null}
                  <Button onClick={() => takeBack(place, id)} variant="quiet">
                    {t('takeBack')}
                    <span className="ds-sr-only">: <span lang="de">{text(id)}</span></span>
                  </Button>
                </li>
              ))}
            </ol>
            <Button aria-label={t('placeHereLabel', { place: name(place) })} disabled={!selected} onClick={() => put(place)} variant="secondary">{t('placeHere')}</Button>
          </div>
        ))}
      </div>
    </section>
  )
}
