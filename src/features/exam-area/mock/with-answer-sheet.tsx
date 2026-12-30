'use client'

import { useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { Switch } from '@/components/ds'
import { acceptedAnswers } from '../item-tasks/rules'
import type { SheetLook } from '../sheets/looks'
import { useIsReady } from '../sheets/ui/use-is-ready'
import { SheetMarks, type MarkedItem } from './sheet-marks'
import type { MockTask } from './types'

type View = 'sheet' | 'tasks'

/** The items of the open section, each with what can be marked for it; nothing of what is right. */
const marked = (tasks: readonly MockTask[]): MarkedItem[] =>
  tasks.flatMap((task) =>
    task.items.map((item) => ({
      choices: acceptedAnswers(item, { part: task.part, targets: task.part === 'hoeren-4' ? task.statements.length : task.texts.length }),
      number: item.number,
      part: task.part,
    })),
  )

/**
 * The tasks of a section of a mock exam, with the answer sheet as a second view of the same answers where the learner
 * asks for it (#261): beside the tasks on a wide screen, and on a narrow one instead of them, with a switch between the
 * two. It only shows and sends what the tasks do, so clocks, recordings and saving are those of the mock. The tasks stay
 * on the page whichever is shown: what was read there is still where it was.
 */
export function WithAnswerSheet({ answers, children, disabled, look, onAnswer, tasks }: {
  answers: Readonly<Record<string, null | string | undefined>>
  children: ReactNode
  disabled: boolean
  look: SheetLook
  onAnswer: (number: number, choice: null | string) => void
  tasks: readonly MockTask[]
}) {
  const t = useTranslations('ExamMock.sheet')
  const [isOn, setIsOn] = useState(false)
  const [shown, setShown] = useState<View>('sheet')
  const isReady = useIsReady()
  const root = useRef<HTMLDivElement>(null)
  // Where each view was read to, so that the switch turns back to the same place.
  const read = useRef<Partial<Record<View, number>>>({})

  function turnTo(view: View) {
    if (view === shown) return
    read.current[shown] = window.scrollY
    const start = window.scrollY + (root.current?.getBoundingClientRect().top ?? 0) - 72
    flushSync(() => setShown(view))
    window.scrollTo(0, read.current[view] ?? Math.max(0, Math.min(window.scrollY, start)))
  }

  return (
    <div className="as-beside" data-on={isOn || undefined} data-shown={shown} ref={root}>
      <Switch
        checked={isOn}
        className="as-beside-switch"
        disabled={!isReady}
        label={t('switch')}
        onCheckedChange={(on) => {
          setIsOn(on)
          setShown('sheet')
          read.current = {}
        }}
      />
      <div className="as-beside-tasks">{children}</div>
      {isOn ? (
        <>
          <div className="as-beside-sheet">
            <SheetMarks disabled={disabled} items={marked(tasks)} look={look} onMark={onAnswer} values={answers} />
          </div>
          <div aria-label={t('view')} className="as-tabs as-beside-views" role="group">
            {(['tasks', 'sheet'] as const).map((view) => (
              <button aria-pressed={view === shown} key={view} onClick={() => turnTo(view)} type="button">{t(view === 'sheet' ? 'switch' : 'tasks')}</button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
