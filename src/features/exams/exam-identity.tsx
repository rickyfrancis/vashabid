'use client'

import { ChevronDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useId, useRef, useState } from 'react'

import { Link, usePathname } from '@/features/i18n/navigation'
import { examPath, examsHubPath } from './paths'
import { exams, type ExamKey } from './registry'
import { examOfAddress } from './tabs'

const focusRing = 'rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
const quietLink = `inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-4 dark:text-brand-300 ${focusRing}`

/**
 * What an exam's pages say at the top (#216): which exam this is, a switcher to the account's other exams and the hub,
 * and the way to the rest of the site.
 */
export function ExamIdentity({ granted }: { granted: readonly ExamKey[] }) {
  const t = useTranslations('ExamArea')
  const pathname = usePathname()
  const here = examOfAddress(pathname)
  const exam = here && granted.includes(here) ? here : granted[0]

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-start gap-x-3">
        <p className="min-w-0 break-words py-2 font-display text-xl font-semibold tracking-tight text-foreground" lang="de">{exams[exam].name}</p>
        {/* Keyed by the page: a link followed closes it. */}
        {granted.length > 1 ? <Switcher key={pathname} others={granted.filter((key) => key !== exam)} /> : null}
      </div>
      <Link className={quietLink} href="/">{t('restOfSite')}</Link>
    </div>
  )
}

/** A disclosure, not a menu: plain links, reached with Tab. */
function Switcher({ others }: { others: readonly ExamKey[] }) {
  const t = useTranslations('ExamArea')
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const list = useId()
  const close = () => setOpen(false)
  const all = useRef<HTMLDivElement>(null)
  // Whether a pointer was used since the last key: then a click closes it, not the blur.
  const byPointer = useRef(false)
  /**
   * The list is in the page, so closing it moves what is below. A press elsewhere therefore closes it at its click,
   * whose target is decided by then, and a scroll by touch, which has none, leaves it open.
   */
  useEffect(() => {
    if (!open) return
    byPointer.current = false
    const press = () => (byPointer.current = true)
    const key = () => (byPointer.current = false)
    const outside = (event: MouseEvent) => {
      if (!all.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('click', outside)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('click', outside)
    }
  }, [open])

  return (
    <div
      // For the keyboard, and only when the focus goes somewhere else: Safari gives a pressed link none, and closing
      // then would take the link away before its click.
      onBlur={(event) => {
        if (!byPointer.current && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        close()
        button.current?.focus()
      }}
      ref={all}
    >
      <button
        aria-controls={list}
        aria-expanded={open}
        className={`inline-flex min-h-11 min-w-11 items-center gap-1 px-2 text-sm font-semibold text-brand-700 dark:text-brand-300 ${focusRing}`}
        // Some browsers give a clicked button no focus, without which leaving it could not be told.
        onClick={(event) => {
          event.currentTarget.focus()
          setOpen(!open)
        }}
        ref={button}
        type="button"
      >
        {t('switchExam')}
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      {/* In the page, not over it: nothing below is half covered while it is open. */}
      <ul className="mb-1 w-max max-w-full rounded-xl border border-border bg-surface-raised p-1" hidden={!open} id={list}>
        {others.map((key) => (
          <li key={key}>
            <Link className={`flex min-h-11 items-center px-3 text-sm font-semibold text-foreground ${focusRing}`} href={examPath(key)} onClick={close}>
              <span lang="de">{exams[key].name}</span>
            </Link>
          </li>
        ))}
        <li>
          <Link className={`flex min-h-11 items-center px-3 text-sm font-semibold text-foreground ${focusRing}`} href={examsHubPath} onClick={close}>{t('allExams')}</Link>
        </li>
      </ul>
    </div>
  )
}
