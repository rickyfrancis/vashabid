'use client'

import { useLocale, useTranslations } from 'next-intl'
import { startTransition, useActionState, useLayoutEffect, useRef, useState } from 'react'

import { Switch } from '@/components/ds'
import { Button, Select } from '@/components/ui'
import type { SheetLook } from '../sheets/looks'
import { useIsReady } from '../sheets/ui/use-is-ready'
import { typeSheetMarks } from './actions'
import { SheetMarks } from './sheet-marks'
import type { MockSheet } from './types'

/**
 * The marks of a printed answer sheet, number by number, as the sheet has them (#151): chosen in a list, or crossed on
 * the answer sheet itself (#261). Both send the same.
 */
export function MarksForm({ look, sheet }: { look: SheetLook; sheet: MockSheet }) {
  const t = useTranslations('ExamMock.marks')
  const locale = useLocale()
  const [state, save, saving] = useActionState(typeSheetMarks.bind(null, sheet.form.number, locale), null)
  const [isOnSheet, setIsOnSheet] = useState(false)
  const [marks, setMarks] = useState<Record<string, string>>({})
  const form = useRef<HTMLFormElement>(null)
  const isReady = useIsReady()

  // What was chosen before the page was ready stands in the lists, and nothing has told React of it: it is taken over
  // here, before a render can put the old values back (#257).
  useLayoutEffect(() => {
    const chosen = Array.from(form.current?.querySelectorAll('select') ?? [], (select) => [select.name.slice('m-'.length), select.value] as const).filter(([, value]) => value !== '')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what the lists hold is known only once the page runs there
    if (chosen.length > 0) setMarks(Object.fromEntries(chosen))
  }, [])
  const mark = (number: number, choice: null | string) => setMarks((before) => ({ ...before, [number]: choice ?? '' }))
  const section = (name: string, prefix: string) => {
    const items = sheet.items.filter(({ part }) => part.startsWith(prefix))
    if (items.length === 0) return null
    return (
      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-semibold text-foreground" lang="de">{name}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map(({ choices, number }) => (
            <label className="flex items-center gap-2" key={number}>
              <span className="w-7 text-right font-semibold tabular-nums">{number}</span>
              <Select className="min-w-0 flex-1" lang="de" name={`m-${number}`} onChange={(event) => mark(number, event.target.value)} value={marks[number] ?? ''}>
                <option lang={locale} value="">{t('none')}</option>
                {choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}
              </Select>
            </label>
          ))}
        </div>
      </fieldset>
    )
  }
  return (
    // Not through the form's own action, which empties the form once it has answered: a refused sheet keeps its marks.
    <form action={save} className="space-y-5" ref={form} onSubmit={(event) => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      startTransition(() => save(data))
    }}>
      <Switch checked={isOnSheet} className="font-semibold" disabled={!isReady} label={t('onSheet')} onCheckedChange={setIsOnSheet} />
      {isOnSheet ? (
        <>
          {sheet.items.map(({ number }) => <input key={number} name={`m-${number}`} type="hidden" value={marks[number] ?? ''} />)}
          <SheetMarks items={sheet.items} look={look} onMark={mark} values={marks} />
        </>
      ) : (
        <>
          {section('Hören', 'hoeren')}
          {section('Lesen', 'lesen')}
        </>
      )}
      <Button disabled={saving} size="lg" type="submit">{t(saving ? 'saving' : 'save')}</Button>
      {state && !saving ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('failed')}</p> : null}
    </form>
  )
}
