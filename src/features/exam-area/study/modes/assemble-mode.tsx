'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { Badge, Button } from '@/components/ds'
import type { StudyLetter } from '@/features/exam/study-types'
import { assembleItems, checkPlaced, places, shuffle, type Place, type Placed, type Verdict } from './assemble'

/** Tap a sentence, then tap where it belongs. Check says right or wrong in words; Again shuffles anew. */
export function AssembleMode({ letter, random }: { letter: StudyLetter; random: () => number }) {
  const t = useTranslations('ExamStudy')
  const items = assembleItems(letter)
  const byId = new Map(items.map((item) => [item.id, item]))
  const [pool, setPool] = useState(() => shuffle(items, random).map(({ id }) => id))
  const [placed, setPlaced] = useState<Placed>({})
  const [selected, setSelected] = useState<null | string>(null)
  const [verdicts, setVerdicts] = useState<null | Verdict[]>(null)
  const [said, setSaid] = useState('')

  const name = (place: Place) => (place === 'opening' ? t('placeOpening') : place === 'closing' ? t('placeClosing') : t('pointLabel', { n: String(place) }))
  const text = (id: string) => byId.get(id)?.german ?? ''
  const verdict = (id: string) => verdicts?.find((each) => each.id === id)

  const select = (id: string) => {
    const now = selected === id ? null : id
    setSelected(now)
    setSaid(now ? t('assembleSelected', { text: text(id) }) : '')
  }
  const put = (place: Place) => {
    if (!selected) return
    setPlaced((now) => ({ ...now, [place]: [...(now[place] ?? []), selected] }))
    setPool((now) => now.filter((id) => id !== selected))
    setSaid(t('assemblePlaced', { place: name(place), text: text(selected) }))
    setSelected(null)
    setVerdicts(null)
  }
  const takeBack = (place: Place, id: string) => {
    setPlaced((now) => ({ ...now, [place]: (now[place] ?? []).filter((each) => each !== id) }))
    setPool((now) => [...now, id])
    setSaid(t('assembleTakenBack', { text: text(id) }))
    setVerdicts(null)
  }
  const check = () => {
    const result = checkPlaced(items, placed)
    setVerdicts(result)
    setSaid(t('assembleScore', { right: String(result.filter(({ right }) => right).length), total: String(result.length) }))
  }
  const again = () => {
    setPool(shuffle(items, random).map(({ id }) => id))
    setPlaced({})
    setSelected(null)
    setVerdicts(null)
    setSaid('')
  }
  const why = (each: Verdict) =>
    each.reason === 'place' ? t('assembleWrongPlace', { place: name(each.belongsIn) })
    : each.reason === 'order' ? t('assembleWrongOrder')
    : each.reason === 'not-placed' ? t('assembleNotPlaced', { place: name(each.belongsIn) })
    : null
  const anyPlaced = pool.length < items.length

  return (
    <section aria-label={t('modes.assemble')} className="study-mode">
      <p className="ds-t-meta">{t('assembleIntro')}</p>
      <h3 className="study-block-head" id="assemble-pool">{t('assemblePool')}</h3>
      {pool.length === 0 ? <p className="ds-t-meta">{t('assemblePoolEmpty')}</p> : null}
      <ul aria-labelledby="assemble-pool" className="study-assemble-pool" hidden={pool.length === 0}>
        {pool.map((id) => (
          <li key={id}>
            <button aria-pressed={selected === id} className="study-assemble-item" lang="de" onClick={() => select(id)} type="button">{text(id)}</button>
            {verdict(id) ? <p className="study-assemble-why"><Badge tone="danger">{t('assembleWrong')}</Badge> {why(verdict(id)!)}</p> : null}
          </li>
        ))}
      </ul>
      <div className="study-mode-actions">
        <Button disabled={!anyPlaced} onClick={check}>{t('assembleCheck')}</Button>
        <Button onClick={again} variant="secondary">{t('assembleAgain')}</Button>
      </div>
      <p aria-live="polite" className="study-mode-said" role="status">{said}</p>
      <div className="study-mode-body">
        {places.map((place) => (
          <div aria-label={name(place)} className="study-mode-block" key={place} role="group">
            <h3 className="study-block-head">
              {name(place)}
              {typeof place === 'number' ? <> · <span lang="de">{letter.points[place - 1]}</span></> : null}
            </h3>
            {(placed[place] ?? []).length === 0 ? <p className="ds-t-meta">{t('placeEmpty')}</p> : null}
            <ol className="study-assemble-placed">
              {(placed[place] ?? []).map((id) => (
                <li key={id}>
                  <span lang="de">{text(id)}</span>
                  {verdict(id) ? (
                    <p className="study-assemble-why">
                      <Badge tone={verdict(id)!.right ? 'success' : 'danger'}>{verdict(id)!.right ? t('assembleRight') : t('assembleWrong')}</Badge> {why(verdict(id)!)}
                    </p>
                  ) : null}
                  <Button aria-label={t('takeBackLabel', { text: text(id) })} onClick={() => takeBack(place, id)} variant="quiet">{t('takeBack')}</Button>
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
