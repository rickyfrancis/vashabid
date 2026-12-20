export type StudyView = 'full' | 'points'

const KEY = 'study-view'
const listeners = new Set<() => void>()

/**
 * Runs in the head of a study letter page, before its first paint: the view the learner chose on this device goes on
 * the page as `data-study-view`, which the style sheet reads, so nothing jumps when the page is drawn or hydrated.
 */
export const studyViewBootScript = `try{if(localStorage.getItem('${KEY}')==='full')document.documentElement.dataset.studyView='full'}catch(e){}`

export const readStudyView = (): StudyView => (document.documentElement.dataset.studyView === 'full' ? 'full' : 'points')

export function subscribeStudyView(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Shows a view and keeps the choice on this device. */
export function setStudyView(view: StudyView) {
  document.documentElement.dataset.studyView = view
  try {
    localStorage.setItem(KEY, view)
  } catch {
    // Storage may be off: the choice then holds until the page is left.
  }
  for (const listener of listeners) listener()
}
