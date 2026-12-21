import { beforeEach, describe, expect, test } from 'vitest'

import { studyViewBootScript } from './boot'

beforeEach(() => {
  delete document.documentElement.dataset.studyView
  localStorage.clear()
})

describe('the view of a study letter, before paint (#195)', () => {
  test('the boot script puts the remembered view on the page before the letter is drawn', () => {
    localStorage.setItem('study-view', 'full')
    new Function(studyViewBootScript)()
    expect(document.documentElement.dataset.studyView).toBe('full')
  })

  test('the boot script leaves point by point alone for no choice, a choice it does not know, or no storage', () => {
    new Function(studyViewBootScript)()
    expect(document.documentElement.dataset.studyView).toBeUndefined()
    localStorage.setItem('study-view', 'nonsense')
    new Function(studyViewBootScript)()
    expect(document.documentElement.dataset.studyView).toBeUndefined()
  })
})
