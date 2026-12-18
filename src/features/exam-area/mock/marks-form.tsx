'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActionState } from 'react'

import { Button, Select } from '@/components/ui'
import { typeSheetMarks } from './actions'
import type { MockSheet } from './types'

/** The marks of a printed answer sheet, number by number, as the sheet has them (#151). */
export function MarksForm({ sheet }: { sheet: MockSheet }) {
  const t = useTranslations('ExamMock.marks')
  const locale = useLocale()
  const [state, save, saving] = useActionState(typeSheetMarks.bind(null, sheet.form.number, locale), null)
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
              <Select className="min-w-0 flex-1" defaultValue="" lang="de" name={`m-${number}`}>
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
    <form action={save} className="space-y-5">
      {section('Hören', 'hoeren')}
      {section('Lesen', 'lesen')}
      <Button disabled={saving} size="lg" type="submit">{t(saving ? 'saving' : 'save')}</Button>
      {state && !saving ? <p className="font-semibold text-error dark:text-accent-300" role="alert">{t('failed')}</p> : null}
    </form>
  )
}
