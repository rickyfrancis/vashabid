import { useLayoutEffect, useSyncExternalStore } from 'react'

import { languageChoice, viewChoice, type DeviceChoice } from './boot'

/**
 * A choice of the study pages that is kept on the device (#195): the view of a letter and the language of the strategy
 * page. It stands on `<html>` as a data attribute, which the style sheet reads. The boot script sets it before the
 * first paint; after a navigation inside the app, where no script of the new page runs, `useChoice` does.
 */
function deviceChoice<Value extends string>({ attribute, storageKey, values }: DeviceChoice<Value>) {
  const [fallback, ...others] = values
  const listeners = new Set<() => void>()
  const read = (): Value => others.find((value) => value === document.documentElement.dataset[attribute]) ?? fallback
  const notify = () => listeners.forEach((listener) => listener())
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }

  const restore = () => {
    if (document.documentElement.dataset[attribute]) return
    try {
      const kept = others.find((value) => value === localStorage.getItem(storageKey))
      if (!kept) return
      document.documentElement.dataset[attribute] = kept
      notify()
    } catch {
      // Storage may be off: the default stays.
    }
  }

  return {
    read,
    /** Shows a value and keeps it on this device. */
    choose(value: Value) {
      document.documentElement.dataset[attribute] = value
      try {
        localStorage.setItem(storageKey, value)
      } catch {
        // Storage may be off: the choice then holds until the page is left.
      }
      notify()
    },
    useChoice(): Value {
      const value = useSyncExternalStore(subscribe, read, () => fallback)
      useLayoutEffect(restore, [])
      return value
    },
  }
}

export const studyView = deviceChoice(viewChoice)
export const studyLanguage = deviceChoice(languageChoice)
export type StudyView = ReturnType<typeof studyView.read>
export type StudyLanguage = ReturnType<typeof studyLanguage.read>
