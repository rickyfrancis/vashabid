'use client'

import { useTranslations } from 'next-intl'

import { Button, Input, Textarea } from '@/components/ui'
import { letterChoices, maxTaskLengths, type LetterTaskText } from '../letter-task'

/**
 * Where the letter task of a test from outside is pasted (#260): the situation and its four points, for task A and,
 * where the test has two, task B. `error`: what is wrong, told once; the empty fields are marked with it.
 */
export function LetterFields({ error, id, onChange, tasks }: { error?: string; id: string; onChange: (tasks: LetterTaskText[]) => void; tasks: LetterTaskText[] }) {
  const t = useTranslations('ExamSheets.form.letter')
  const change = (at: number, next: Partial<LetterTaskText>) => onChange(tasks.map((task, index) => (index === at ? { ...task, ...next } : task)))
  const marked = (value: string) => (error && value.trim() === '' ? { 'aria-describedby': `${id}-error`, 'aria-invalid': true } : {})

  return (
    <div className="space-y-3 pb-3">
      <p className="text-sm text-muted">{t('hint')}</p>
      {error ? <p className="text-sm font-semibold text-error dark:text-accent-300" id={`${id}-error`} role="alert">{error}</p> : null}
      {tasks.map((task, at) => {
        const letter = letterChoices[at].toUpperCase()
        return (
          <div className="space-y-2" key={letter}>
            <p aria-hidden="true" className="font-semibold text-foreground">{t('task', { task: letter })}</p>
            <label className="block text-sm font-semibold text-foreground">
              {t('situation', { task: letter })}
              <Textarea
                {...marked(task.situation)}
                autoComplete="off"
                className="mt-1 font-normal"
                lang="de"
                maxLength={maxTaskLengths.situation}
                onChange={(event) => change(at, { situation: event.target.value })}
                rows={4}
                value={task.situation}
              />
            </label>
            {task.points.map((point, index) => (
              <label className="block text-sm font-semibold text-foreground" key={index}>
                {t('point', { number: index + 1, task: letter })}
                <Input
                  {...marked(point)}
                  autoComplete="off"
                  className="mt-1 font-normal"
                  lang="de"
                  maxLength={maxTaskLengths.point}
                  onChange={(event) => change(at, { points: task.points.map((old, which) => (which === index ? event.target.value : old)) })}
                  value={point}
                />
              </label>
            ))}
          </div>
        )
      })}
      {tasks.length < letterChoices.length ? (
        <Button onClick={() => onChange([...tasks, { points: ['', '', '', ''], situation: '' }])} variant="secondary">{t('addB')}</Button>
      ) : (
        <Button onClick={() => onChange(tasks.slice(0, 1))} variant="ghost">{t('removeB')}</Button>
      )}
    </div>
  )
}
